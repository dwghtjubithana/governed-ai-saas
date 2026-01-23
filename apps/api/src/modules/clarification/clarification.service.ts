import { Injectable, Logger } from '@nestjs/common';
import { AgentsService } from '../agents/agents.service';
import { ClassifierService } from '../classifier/classifier.service';
import { ClassificationResult } from '../classifier/classifier.types';
import {
  ClarificationQuestion,
  ClarificationAnswer,
  AnalyzeIntentResponse,
  ClarificationContext,
  QuestionGenerationResult,
  CLARIFICATION_CONFIDENCE_THRESHOLD,
  MAX_CLARIFICATION_QUESTIONS,
} from './clarification.types';

@Injectable()
export class ClarificationService {
  private readonly logger = new Logger(ClarificationService.name);

  constructor(
    private readonly agentsService: AgentsService,
    private readonly classifierService: ClassifierService,
  ) {}

  /**
   * Analyzes user intent and determines if clarification questions are needed.
   * Returns classification preview and questions if confidence is below threshold.
   */
  async analyzeIntent(intent: string): Promise<AnalyzeIntentResponse> {
    this.logger.log(`Analyzing intent: "${intent.substring(0, 100)}..."`);

    // First, run classification to understand the project
    const classification = await this.classifierService.classify(intent);

    // Build preview from classification
    const preview = {
      suggestedFeatures: classification.scope.features,
      suggestedTechnologies: classification.scope.technologies,
      estimatedDeliverables: classification.scope.deliverables,
    };

    const classificationPreview = {
      projectType: classification.projectType,
      complexity: classification.complexity,
      estimatedPhases: classification.estimatedPhases,
    };

    // If confidence is high enough, no clarification needed
    if (
      classification.confidence >= CLARIFICATION_CONFIDENCE_THRESHOLD &&
      !classification.clarifyingQuestions?.length
    ) {
      this.logger.log(
        `High confidence (${classification.confidence}), skipping clarification`,
      );
      return {
        needsClarification: false,
        confidence: classification.confidence,
        classification: classificationPreview,
        preview,
      };
    }

    // Generate structured questions with options
    const questions = await this.generateQuestions(intent, classification);

    // If no questions generated, proceed without clarification
    if (questions.length === 0) {
      this.logger.log('No clarification questions generated');
      return {
        needsClarification: false,
        confidence: classification.confidence,
        classification: classificationPreview,
        preview,
      };
    }

    this.logger.log(`Generated ${questions.length} clarification questions`);

    return {
      needsClarification: true,
      confidence: classification.confidence,
      questions,
      classification: classificationPreview,
      preview,
    };
  }

  /**
   * Generates structured clarification questions with options using LLM.
   */
  async generateQuestions(
    intent: string,
    classification: ClassificationResult,
  ): Promise<ClarificationQuestion[]> {
    const provider = this.agentsService.getProvider();

    // Determine if the intent is technical based on keywords
    const isTechnical = this.isIntentTechnical(intent);

    const prompt = this.buildQuestionGenerationPrompt(
      intent,
      classification,
      isTechnical,
    );

    try {
      const result = await provider.generate({
        prompt,
        model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
        temperature: 0.4,
        maxTokens: 2500,
        metadata: { task: 'clarification_questions' },
      });

      const parsed = this.parseQuestionsResponse(result.text);
      return parsed.questions.slice(0, MAX_CLARIFICATION_QUESTIONS);
    } catch (error) {
      this.logger.error(`Failed to generate questions: ${error}`);
      // Return empty array on failure - proceed without clarification
      return [];
    }
  }

  /**
   * Builds an enriched intent string that incorporates user's answers.
   * This enriched intent is passed to all workflow phases.
   */
  buildEnrichedIntent(
    originalIntent: string,
    answers: ClarificationAnswer[],
    questions: ClarificationQuestion[],
  ): string {
    if (!answers || answers.length === 0) {
      return originalIntent;
    }

    const answerContext = answers
      .map((answer) => {
        const question = questions.find((q) => q.id === answer.questionId);
        if (!question) return '';

        let value: string;
        if (answer.customValue) {
          value = answer.customValue;
        } else if (answer.selectedOptionId) {
          const option = question.options.find(
            (o) => o.id === answer.selectedOptionId,
          );
          value = option?.label || 'Not specified';
        } else {
          return '';
        }

        return `${question.question}: ${value}`;
      })
      .filter(Boolean)
      .join('\n');

    if (!answerContext) {
      return originalIntent;
    }

    return `${originalIntent}

--- Additional Context from User ---
${answerContext}`;
  }

  /**
   * Creates a clarification context object to store in the workflow.
   */
  createClarificationContext(
    questions: ClarificationQuestion[],
    answers: ClarificationAnswer[],
    skipped: boolean,
    enrichedIntent?: string,
  ): ClarificationContext {
    return {
      questions,
      answers,
      skipped,
      analyzedAt: new Date().toISOString(),
      enrichedIntent,
    };
  }

  /**
   * Determines if the user's intent is technical based on keywords.
   */
  private isIntentTechnical(intent: string): boolean {
    const technicalKeywords = [
      'api',
      'database',
      'backend',
      'frontend',
      'react',
      'vue',
      'angular',
      'node',
      'python',
      'java',
      'typescript',
      'javascript',
      'sql',
      'nosql',
      'mongodb',
      'postgresql',
      'redis',
      'docker',
      'kubernetes',
      'aws',
      'azure',
      'gcp',
      'microservices',
      'graphql',
      'rest',
      'oauth',
      'jwt',
      'authentication',
      'authorization',
      'websocket',
      'ci/cd',
      'devops',
      'terraform',
      'nginx',
      'ssl',
      'https',
      'encryption',
      'algorithm',
      'data structure',
      'framework',
      'library',
      'sdk',
      'cli',
    ];

    const intentLower = intent.toLowerCase();
    return technicalKeywords.some((keyword) => intentLower.includes(keyword));
  }

  /**
   * Builds the prompt for generating clarification questions.
   */
  private buildQuestionGenerationPrompt(
    intent: string,
    classification: ClassificationResult,
    isTechnical: boolean,
  ): string {
    const technicalGuidance = isTechnical
      ? `The user appears to be technically savvy. You may include technical questions about architecture, frameworks, or implementation details if relevant.`
      : `The user appears to be non-technical. Keep questions simple and avoid jargon. Focus on business goals, user needs, and desired outcomes rather than technical details.`;

    return `You are a helpful assistant that asks clarifying questions to better understand project requirements before work begins.

USER'S PROJECT REQUEST:
"${intent}"

INITIAL CLASSIFICATION:
- Project Type: ${classification.projectType}
- Team Type: ${classification.teamType}
- Complexity: ${classification.complexity}
- Confidence: ${classification.confidence}
- Existing clarifying questions from classifier: ${JSON.stringify(classification.clarifyingQuestions)}

${technicalGuidance}

IMPORTANT GUIDELINES:
1. Only ask questions that will meaningfully improve the output quality
2. Maximum ${MAX_CLARIFICATION_QUESTIONS} questions
3. Each question MUST have 3-5 suggested answer options plus an "Other" option for custom input
4. Focus on the most impactful clarifications that affect core deliverables
5. Questions should be clear and easy to understand
6. Options should cover the most common/likely answers
7. Include brief context explaining why each question matters

Question categories to consider:
- scope: What to include/exclude, features, boundaries
- audience: Who will use/read/benefit from this
- technology: Technical preferences (only if user is technical)
- timeline: Urgency, phasing, MVP vs full version
- budget: Resource constraints, quality vs speed tradeoffs

Respond with ONLY a JSON object in this exact format:
{
  "questions": [
    {
      "id": "q1",
      "question": "Clear question text ending with ?",
      "context": "Brief 1-sentence explanation of why this matters",
      "category": "scope" | "technology" | "timeline" | "budget" | "audience" | "other",
      "isRequired": false,
      "options": [
        { "id": "o1", "label": "Option 1", "description": "Optional brief description" },
        { "id": "o2", "label": "Option 2" },
        { "id": "o3", "label": "Option 3" },
        { "id": "other", "label": "Other", "isOther": true }
      ]
    }
  ],
  "reasoning": "Brief explanation of why these questions were chosen"
}

If no clarification questions are truly needed (the request is already clear), return:
{
  "questions": [],
  "reasoning": "The request is clear enough to proceed"
}`;
  }

  /**
   * Parses the LLM response to extract questions.
   */
  private parseQuestionsResponse(response: string): QuestionGenerationResult {
    try {
      // Extract JSON from response (handle markdown code blocks)
      let jsonStr = response;
      const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        jsonStr = jsonMatch[1];
      }

      const parsed = JSON.parse(jsonStr.trim());

      // Validate and normalize questions
      const questions: ClarificationQuestion[] = (parsed.questions || []).map(
        (q: ClarificationQuestion, index: number) => ({
          id: q.id || `q${index + 1}`,
          question: q.question || '',
          context: q.context || '',
          category: this.normalizeCategory(q.category),
          isRequired: q.isRequired || false,
          options: this.normalizeOptions(q.options, index),
        }),
      );

      // Filter out invalid questions
      const validQuestions = questions.filter(
        (q) => q.question && q.options.length >= 2,
      );

      return {
        questions: validQuestions,
        reasoning: parsed.reasoning,
      };
    } catch (error) {
      this.logger.warn(`Failed to parse questions response: ${error}`);
      return { questions: [] };
    }
  }

  /**
   * Normalizes question category.
   */
  private normalizeCategory(
    category: string,
  ): ClarificationQuestion['category'] {
    const validCategories: ClarificationQuestion['category'][] = [
      'scope',
      'technology',
      'timeline',
      'budget',
      'audience',
      'other',
    ];
    return validCategories.includes(
      category as ClarificationQuestion['category'],
    )
      ? (category as ClarificationQuestion['category'])
      : 'other';
  }

  /**
   * Normalizes and ensures options have proper IDs.
   */
  private normalizeOptions(
    options: ClarificationQuestion['options'],
    questionIndex: number,
  ): ClarificationQuestion['options'] {
    if (!Array.isArray(options)) {
      return [
        { id: `q${questionIndex + 1}_other`, label: 'Other', isOther: true },
      ];
    }

    const normalized = options.map((opt, optIndex) => ({
      id: opt.id || `q${questionIndex + 1}_o${optIndex + 1}`,
      label: opt.label || `Option ${optIndex + 1}`,
      description: opt.description,
      isOther: opt.isOther || false,
    }));

    // Ensure there's an "Other" option
    const hasOther = normalized.some((opt) => opt.isOther);
    if (!hasOther) {
      normalized.push({
        id: `q${questionIndex + 1}_other`,
        label: 'Other',
        description: undefined,
        isOther: true,
      });
    }

    return normalized;
  }
}
