# Phase 8: Intelligent Context Management

> **Goal**: Enable agents to understand, navigate, and maintain consistency across generated content - for ALL project categories.

---

## Core Insight

The same principles that help with code quality also help with document quality:

| Principle | Code Projects | Document Projects |
|-----------|--------------|-------------------|
| **Semantic Search** | Find related functions/classes | Find related sections/concepts |
| **Style Consistency** | camelCase, semicolons, imports | Tone, terminology, formatting |
| **Dependency Tracking** | imports/exports between files | Cross-references between sections |
| **Smart Context** | Relevant code chunks | Relevant document sections |

---

## Phase 8.0: Foundation Services

### 8.0.1 Content Embedding Service

Universal service that creates vector embeddings for any content type.

```typescript
// apps/api/src/modules/context/content-embedding.service.ts

interface ContentChunk {
  id: string;
  workflowId: string;
  filePath: string;
  chunkType: ChunkType;
  content: string;
  embedding?: number[];  // 1536 dimensions (OpenAI)
  metadata: ChunkMetadata;
}

type ChunkType =
  // Code chunks
  | 'function' | 'class' | 'component' | 'interface' | 'constant'
  // Document chunks
  | 'section' | 'paragraph' | 'table' | 'list' | 'definition'
  // Finance chunks
  | 'formula' | 'metric' | 'assumption' | 'projection'
  // Marketing chunks
  | 'headline' | 'cta' | 'value_prop' | 'audience_segment';

interface ChunkMetadata {
  // Common
  startLine: number;
  endLine: number;
  category: ProjectCategory;

  // Code-specific
  exports?: string[];
  imports?: string[];

  // Document-specific
  heading?: string;
  headingLevel?: number;

  // Finance-specific
  references?: string[];  // Cell references, other metrics

  // Marketing-specific
  targetAudience?: string;
  campaignPhase?: string;
}

@Injectable()
export class ContentEmbeddingService {
  constructor(
    private readonly openai: OpenAiProvider,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Chunk content based on type and create embeddings
   */
  async indexContent(
    workflowId: string,
    filePath: string,
    content: string,
    category: ProjectCategory,
  ): Promise<ContentChunk[]> {
    const chunks = this.chunkContent(content, filePath, category);

    // Batch embed all chunks
    const embeddings = await this.createEmbeddings(
      chunks.map(c => c.content)
    );

    // Save to database
    const savedChunks = await this.saveChunks(
      workflowId,
      chunks.map((c, i) => ({ ...c, embedding: embeddings[i] }))
    );

    return savedChunks;
  }

  /**
   * Semantic search across indexed content
   */
  async search(
    workflowId: string,
    query: string,
    options: SearchOptions = {},
  ): Promise<SearchResult[]> {
    const queryEmbedding = await this.createEmbedding(query);

    // Vector similarity search using pgvector
    const results = await this.prisma.$queryRaw`
      SELECT
        id, file_path, content, chunk_type, metadata,
        1 - (embedding <=> ${queryEmbedding}::vector) as similarity
      FROM content_chunks
      WHERE workflow_id = ${workflowId}
        AND (${options.chunkTypes}::text[] IS NULL
             OR chunk_type = ANY(${options.chunkTypes}::text[]))
      ORDER BY embedding <=> ${queryEmbedding}::vector
      LIMIT ${options.limit || 10}
    `;

    return results;
  }

  /**
   * Smart chunking based on content type
   */
  private chunkContent(
    content: string,
    filePath: string,
    category: ProjectCategory,
  ): Omit<ContentChunk, 'id' | 'workflowId' | 'embedding'>[] {
    const ext = filePath.split('.').pop()?.toLowerCase() || '';

    switch (category) {
      case 'development':
        return this.chunkCode(content, ext);
      case 'finance':
        return this.chunkFinancial(content, ext);
      case 'marketing':
        return this.chunkMarketing(content, ext);
      case 'administration':
      case 'business':
        return this.chunkDocument(content, ext);
      default:
        return this.chunkGeneric(content);
    }
  }

  /**
   * Chunk code by functions, classes, components
   */
  private chunkCode(content: string, ext: string): ContentChunk[] {
    const chunks: ContentChunk[] = [];

    // Use TypeScript AST for JS/TS files
    if (['js', 'jsx', 'ts', 'tsx'].includes(ext)) {
      const ts = require('typescript');
      const sourceFile = ts.createSourceFile(
        'file.' + ext,
        content,
        ts.ScriptTarget.Latest,
        true
      );

      const visit = (node: any) => {
        // Function declarations
        if (ts.isFunctionDeclaration(node) && node.name) {
          chunks.push(this.createCodeChunk(node, content, 'function'));
        }
        // Arrow functions assigned to const
        if (ts.isVariableStatement(node)) {
          // Check for arrow function or function expression
          const decl = node.declarationList.declarations[0];
          if (decl?.initializer &&
              (ts.isArrowFunction(decl.initializer) ||
               ts.isFunctionExpression(decl.initializer))) {
            chunks.push(this.createCodeChunk(node, content, 'function'));
          }
        }
        // Classes
        if (ts.isClassDeclaration(node) && node.name) {
          chunks.push(this.createCodeChunk(node, content, 'class'));
        }
        // Interfaces
        if (ts.isInterfaceDeclaration(node)) {
          chunks.push(this.createCodeChunk(node, content, 'interface'));
        }

        ts.forEachChild(node, visit);
      };

      visit(sourceFile);
    }

    // For HTML, chunk by major sections
    if (['html', 'htm'].includes(ext)) {
      // Split by <section>, <div id="...">, <main>, etc.
      const sectionPattern = /<(section|main|article|header|footer|div\s+id=)[^>]*>[\s\S]*?<\/\1>/gi;
      // ... implementation
    }

    // For CSS, chunk by rule blocks
    if (['css', 'scss'].includes(ext)) {
      // Split by selector blocks
      // ... implementation
    }

    return chunks;
  }

  /**
   * Chunk financial content by metrics, assumptions, projections
   */
  private chunkFinancial(content: string, ext: string): ContentChunk[] {
    const chunks: ContentChunk[] = [];

    // For markdown financial reports
    if (ext === 'md') {
      // Extract sections with financial data
      const sections = this.extractMarkdownSections(content);

      for (const section of sections) {
        // Detect section type
        const type = this.detectFinancialChunkType(section);
        chunks.push({
          filePath: '',
          chunkType: type,
          content: section.content,
          metadata: {
            startLine: section.startLine,
            endLine: section.endLine,
            category: 'finance',
            heading: section.heading,
            headingLevel: section.level,
            references: this.extractFinancialReferences(section.content),
          },
        });
      }
    }

    // For CSV/spreadsheet-like content
    if (['csv', 'tsv'].includes(ext)) {
      // Chunk by logical row groups (headers, data sections)
      // ... implementation
    }

    return chunks;
  }

  /**
   * Chunk marketing content by campaign elements
   */
  private chunkMarketing(content: string, ext: string): ContentChunk[] {
    const chunks: ContentChunk[] = [];

    // For marketing documents
    if (ext === 'md') {
      const sections = this.extractMarkdownSections(content);

      for (const section of sections) {
        const type = this.detectMarketingChunkType(section);
        chunks.push({
          filePath: '',
          chunkType: type,
          content: section.content,
          metadata: {
            startLine: section.startLine,
            endLine: section.endLine,
            category: 'marketing',
            heading: section.heading,
            targetAudience: this.extractTargetAudience(section.content),
          },
        });
      }
    }

    // For HTML (landing pages, emails)
    if (['html', 'htm'].includes(ext)) {
      // Extract headlines, CTAs, value props
      chunks.push(...this.extractMarketingHtmlElements(content));
    }

    return chunks;
  }

  /**
   * Chunk general documents by sections and paragraphs
   */
  private chunkDocument(content: string, ext: string): ContentChunk[] {
    const chunks: ContentChunk[] = [];

    if (ext === 'md') {
      const sections = this.extractMarkdownSections(content);

      for (const section of sections) {
        chunks.push({
          filePath: '',
          chunkType: 'section',
          content: section.content,
          metadata: {
            startLine: section.startLine,
            endLine: section.endLine,
            category: 'business',
            heading: section.heading,
            headingLevel: section.level,
          },
        });
      }
    }

    return chunks;
  }
}
```

---

### 8.0.2 Style Tracker Service

Extracts and enforces style patterns for ANY content type.

```typescript
// apps/api/src/modules/context/style-tracker.service.ts

interface StyleProfile {
  category: ProjectCategory;

  // Universal
  formatting: FormattingStyle;
  terminology: Map<string, string>;  // Preferred terms

  // Code-specific
  code?: CodeStyle;

  // Document-specific
  document?: DocumentStyle;

  // Finance-specific
  finance?: FinanceStyle;

  // Marketing-specific
  marketing?: MarketingStyle;
}

interface FormattingStyle {
  // Text
  headingCase: 'title' | 'sentence' | 'lower';
  listStyle: 'bullets' | 'numbers' | 'dashes';
  emphasisStyle: 'bold' | 'italic' | 'both';

  // Numbers
  currencyFormat: string;  // '$1,234.56' vs '1.234,56 €'
  percentFormat: string;   // '50%' vs '50 percent'
  dateFormat: string;      // 'MM/DD/YYYY' vs 'DD-MM-YYYY'
}

interface CodeStyle {
  indentation: 'tabs' | 'spaces';
  indentSize: number;
  quotes: 'single' | 'double';
  semicolons: boolean;
  trailingCommas: boolean;
  namingConvention: {
    variables: 'camelCase' | 'snake_case';
    functions: 'camelCase' | 'snake_case';
    classes: 'PascalCase';
    constants: 'SCREAMING_SNAKE' | 'camelCase';
    files: 'kebab-case' | 'camelCase' | 'PascalCase';
  };
  importOrder: string[];  // ['react', 'external', 'internal', 'relative']
  maxLineLength: number;
}

interface DocumentStyle {
  // Structure
  sectionNaming: 'numbered' | 'named' | 'both';
  tocStyle: 'detailed' | 'minimal' | 'none';

  // Voice
  perspective: 'first_person' | 'third_person' | 'passive';
  formality: 'formal' | 'professional' | 'casual';

  // References
  citationStyle: 'inline' | 'footnote' | 'endnote';
}

interface FinanceStyle {
  // Numbers
  decimalPlaces: number;
  thousandSeparator: ',' | '.' | ' ';
  negativeFormat: 'parentheses' | 'minus' | 'red';

  // Terminology
  revenueTerms: string[];  // ['revenue', 'sales', 'income']
  costTerms: string[];     // ['costs', 'expenses', 'expenditure']

  // Assumptions
  assumptionFormat: 'inline' | 'separate_section' | 'footnotes';

  // Projections
  projectionPeriod: 'monthly' | 'quarterly' | 'yearly';
}

interface MarketingStyle {
  // Voice
  brandVoice: string[];  // ['professional', 'friendly', 'innovative']
  toneKeywords: string[];

  // CTAs
  ctaStyle: 'imperative' | 'question' | 'benefit';
  ctaExamples: string[];

  // Messaging
  valuePropsFormat: 'benefits' | 'features' | 'outcomes';
  socialProof: boolean;
}

@Injectable()
export class StyleTrackerService {
  private readonly logger = new Logger(StyleTrackerService.name);

  /**
   * Analyze content and extract style patterns
   */
  analyzeStyle(
    files: { path: string; content: string }[],
    category: ProjectCategory,
  ): StyleProfile {
    const profile: StyleProfile = {
      category,
      formatting: this.extractFormattingStyle(files),
      terminology: this.extractTerminology(files, category),
    };

    switch (category) {
      case 'development':
        profile.code = this.extractCodeStyle(files);
        break;
      case 'finance':
        profile.finance = this.extractFinanceStyle(files);
        break;
      case 'marketing':
        profile.marketing = this.extractMarketingStyle(files);
        break;
      case 'administration':
      case 'business':
        profile.document = this.extractDocumentStyle(files);
        break;
    }

    return profile;
  }

  /**
   * Generate a style guide prompt for agents
   */
  generateStylePrompt(profile: StyleProfile): string {
    const sections: string[] = [];

    // Universal formatting
    sections.push(this.formatFormattingRules(profile.formatting));

    // Category-specific
    switch (profile.category) {
      case 'development':
        sections.push(this.formatCodeRules(profile.code!));
        break;
      case 'finance':
        sections.push(this.formatFinanceRules(profile.finance!));
        break;
      case 'marketing':
        sections.push(this.formatMarketingRules(profile.marketing!));
        break;
      case 'administration':
      case 'business':
        sections.push(this.formatDocumentRules(profile.document!));
        break;
    }

    // Terminology consistency
    if (profile.terminology.size > 0) {
      sections.push(this.formatTerminologyRules(profile.terminology));
    }

    return `## STYLE GUIDE (match existing content)\n\n${sections.join('\n\n')}`;
  }

  // ============ EXTRACTION METHODS ============

  private extractCodeStyle(files: { path: string; content: string }[]): CodeStyle {
    const codeFiles = files.filter(f =>
      /\.(js|jsx|ts|tsx|css|scss)$/.test(f.path)
    );

    if (codeFiles.length === 0) {
      return this.defaultCodeStyle();
    }

    // Analyze first 3 code files
    const samples = codeFiles.slice(0, 3);

    // Indentation
    const indentMatch = samples[0]?.content.match(/^(\s+)/m);
    const useTabs = indentMatch?.[1]?.includes('\t') ?? false;
    const indentSize = useTabs ? 1 : (indentMatch?.[1]?.length ?? 2);

    // Quotes
    const singleCount = (samples[0]?.content.match(/'/g) || []).length;
    const doubleCount = (samples[0]?.content.match(/"/g) || []).length;
    const quotes = singleCount > doubleCount ? 'single' : 'double';

    // Semicolons
    const hasSemis = /;\s*\n/.test(samples[0]?.content || '');

    // Naming conventions (detect from variable names)
    const camelVars = (samples[0]?.content.match(/\b[a-z][a-zA-Z0-9]*\b/g) || []).length;
    const snakeVars = (samples[0]?.content.match(/\b[a-z][a-z0-9_]*\b/g) || []).length;

    return {
      indentation: useTabs ? 'tabs' : 'spaces',
      indentSize,
      quotes,
      semicolons: hasSemis,
      trailingCommas: /,\s*[\]\}]/.test(samples[0]?.content || ''),
      namingConvention: {
        variables: camelVars > snakeVars ? 'camelCase' : 'snake_case',
        functions: 'camelCase',
        classes: 'PascalCase',
        constants: 'SCREAMING_SNAKE',
        files: 'kebab-case',
      },
      importOrder: ['external', 'internal', 'relative'],
      maxLineLength: 100,
    };
  }

  private extractFinanceStyle(files: { path: string; content: string }[]): FinanceStyle {
    const content = files.map(f => f.content).join('\n');

    // Detect currency format
    const usCurrency = (content.match(/\$[\d,]+\.?\d*/g) || []).length;
    const euCurrency = (content.match(/[\d.]+,?\d*\s*€/g) || []).length;

    // Detect negative format
    const hasParens = /\([\d,]+\.?\d*\)/.test(content);

    // Detect terminology
    const usesRevenue = /\brevenue\b/i.test(content);
    const usesSales = /\bsales\b/i.test(content);
    const usesIncome = /\bincome\b/i.test(content);

    return {
      decimalPlaces: 2,
      thousandSeparator: usCurrency > euCurrency ? ',' : '.',
      negativeFormat: hasParens ? 'parentheses' : 'minus',
      revenueTerms: [
        usesRevenue ? 'revenue' : null,
        usesSales ? 'sales' : null,
        usesIncome ? 'income' : null,
      ].filter(Boolean) as string[],
      costTerms: ['costs', 'expenses'],
      assumptionFormat: /## Assumptions/i.test(content) ? 'separate_section' : 'inline',
      projectionPeriod: /Q[1-4]/.test(content) ? 'quarterly' : 'yearly',
    };
  }

  private extractMarketingStyle(files: { path: string; content: string }[]): MarketingStyle {
    const content = files.map(f => f.content).join('\n');

    // Detect CTA style
    const imperativeCTAs = (content.match(/\b(Get|Start|Try|Join|Download|Sign up)\b/gi) || []).length;
    const questionCTAs = (content.match(/\b(Ready to|Want to|Looking for)\b/gi) || []).length;

    // Extract actual CTAs used
    const ctaExamples = content.match(/\b(Get started|Sign up|Learn more|Try free|Contact us)\b/gi) || [];

    // Detect voice
    const formal = /\b(solutions|enterprise|comprehensive)\b/i.test(content);
    const casual = /\b(awesome|cool|super)\b/i.test(content);

    return {
      brandVoice: formal ? ['professional'] : casual ? ['casual', 'friendly'] : ['professional'],
      toneKeywords: [],
      ctaStyle: imperativeCTAs > questionCTAs ? 'imperative' : 'question',
      ctaExamples: [...new Set(ctaExamples.map(c => c.toLowerCase()))],
      valuePropsFormat: 'benefits',
      socialProof: /\b(trusted by|customers|testimonial)\b/i.test(content),
    };
  }

  private extractDocumentStyle(files: { path: string; content: string }[]): DocumentStyle {
    const content = files.map(f => f.content).join('\n');

    // Detect section numbering
    const numberedSections = /^#+\s*\d+[\.\)]/m.test(content);

    // Detect perspective
    const firstPerson = (content.match(/\b(we|our|us)\b/gi) || []).length;
    const thirdPerson = (content.match(/\b(the company|the organization|it)\b/gi) || []).length;
    const passive = (content.match(/\b(is|are|was|were)\s+\w+ed\b/gi) || []).length;

    return {
      sectionNaming: numberedSections ? 'numbered' : 'named',
      tocStyle: /^## (Table of Contents|Contents)/mi.test(content) ? 'detailed' : 'none',
      perspective: passive > firstPerson && passive > thirdPerson
        ? 'passive'
        : firstPerson > thirdPerson ? 'first_person' : 'third_person',
      formality: /\b(shall|hereby|pursuant)\b/i.test(content) ? 'formal' : 'professional',
      citationStyle: 'inline',
    };
  }

  // ============ PROMPT GENERATION ============

  private formatCodeRules(style: CodeStyle): string {
    return `### Code Style
- Indentation: ${style.indentation} (${style.indentSize} ${style.indentation === 'tabs' ? 'tab' : 'spaces'})
- Quotes: ${style.quotes}
- Semicolons: ${style.semicolons ? 'required' : 'omit'}
- Variables: ${style.namingConvention.variables} (e.g., ${style.namingConvention.variables === 'camelCase' ? 'getUserById' : 'get_user_by_id'})
- Functions: ${style.namingConvention.functions}
- Classes: ${style.namingConvention.classes}
- Constants: ${style.namingConvention.constants}`;
  }

  private formatFinanceRules(style: FinanceStyle): string {
    return `### Financial Formatting
- Currency: Use ${style.thousandSeparator === ',' ? 'US format ($1,234.56)' : 'EU format (1.234,56 €)'}
- Decimals: ${style.decimalPlaces} decimal places for monetary values
- Negatives: Show as ${style.negativeFormat === 'parentheses' ? '(1,234)' : '-1,234'}
- Terminology: Use "${style.revenueTerms[0] || 'revenue'}" for income, "${style.costTerms[0] || 'costs'}" for expenses
- Projections: ${style.projectionPeriod} periods
- Assumptions: ${style.assumptionFormat === 'separate_section' ? 'List in dedicated section' : 'State inline'}`;
  }

  private formatMarketingRules(style: MarketingStyle): string {
    return `### Marketing Style
- Brand Voice: ${style.brandVoice.join(', ')}
- CTAs: Use ${style.ctaStyle} style (e.g., "${style.ctaExamples[0] || 'Get started'}")
- Value Props: Focus on ${style.valuePropsFormat}
- Social Proof: ${style.socialProof ? 'Include testimonials/stats' : 'Not required'}`;
  }

  private formatDocumentRules(style: DocumentStyle): string {
    return `### Document Style
- Sections: ${style.sectionNaming === 'numbered' ? 'Number sections (1.1, 1.2)' : 'Use descriptive names'}
- Perspective: Write in ${style.perspective.replace('_', ' ')}
- Formality: ${style.formality}
- Table of Contents: ${style.tocStyle === 'none' ? 'Not required' : 'Include'}`;
  }

  private formatTerminologyRules(terms: Map<string, string>): string {
    const termList = Array.from(terms.entries())
      .map(([avoid, use]) => `- Use "${use}" not "${avoid}"`)
      .join('\n');

    return `### Terminology
${termList}`;
  }
}
```

---

### 8.0.3 Dependency Graph Service

Tracks relationships between content pieces.

```typescript
// apps/api/src/modules/context/dependency-graph.service.ts

interface DependencyNode {
  id: string;
  path: string;
  type: NodeType;
  exports: string[];    // What this node provides
  imports: string[];    // What this node needs
  references: string[]; // Soft references (mentions)
}

type NodeType =
  | 'code_file' | 'component' | 'service' | 'model'
  | 'document' | 'section'
  | 'financial_model' | 'metric' | 'assumption'
  | 'campaign' | 'asset';

interface DependencyEdge {
  from: string;  // Node ID
  to: string;    // Node ID
  type: 'imports' | 'extends' | 'references' | 'depends_on';
  strength: 'strong' | 'weak';  // Strong = breaking, Weak = informational
}

@Injectable()
export class DependencyGraphService {
  private graphs: Map<string, { nodes: Map<string, DependencyNode>; edges: DependencyEdge[] }> = new Map();

  /**
   * Add a file to the dependency graph
   */
  addFile(
    workflowId: string,
    path: string,
    content: string,
    category: ProjectCategory,
  ): void {
    if (!this.graphs.has(workflowId)) {
      this.graphs.set(workflowId, { nodes: new Map(), edges: [] });
    }

    const graph = this.graphs.get(workflowId)!;

    const node: DependencyNode = {
      id: path,
      path,
      type: this.detectNodeType(path, category),
      exports: this.extractExports(content, path, category),
      imports: this.extractImports(content, path, category),
      references: this.extractReferences(content, category),
    };

    graph.nodes.set(path, node);

    // Create edges based on imports
    for (const imp of node.imports) {
      // Find the node that provides this export
      for (const [otherPath, otherNode] of graph.nodes) {
        if (otherNode.exports.includes(imp)) {
          graph.edges.push({
            from: path,
            to: otherPath,
            type: 'imports',
            strength: 'strong',
          });
        }
      }
    }

    // Create edges based on references
    for (const ref of node.references) {
      for (const [otherPath, otherNode] of graph.nodes) {
        if (otherNode.exports.includes(ref) || otherPath.includes(ref)) {
          graph.edges.push({
            from: path,
            to: otherPath,
            type: 'references',
            strength: 'weak',
          });
        }
      }
    }
  }

  /**
   * Get files that would be affected by changing a file
   */
  getImpactedFiles(workflowId: string, path: string): string[] {
    const graph = this.graphs.get(workflowId);
    if (!graph) return [];

    const impacted = new Set<string>();
    const visited = new Set<string>();

    const traverse = (nodePath: string) => {
      if (visited.has(nodePath)) return;
      visited.add(nodePath);

      // Find all edges pointing TO this node (dependents)
      for (const edge of graph.edges) {
        if (edge.to === nodePath && edge.strength === 'strong') {
          impacted.add(edge.from);
          traverse(edge.from);
        }
      }
    };

    traverse(path);
    return Array.from(impacted);
  }

  /**
   * Get files that this file depends on
   */
  getDependencies(workflowId: string, path: string): string[] {
    const graph = this.graphs.get(workflowId);
    if (!graph) return [];

    const node = graph.nodes.get(path);
    if (!node) return [];

    return graph.edges
      .filter(e => e.from === path)
      .map(e => e.to);
  }

  /**
   * Get what a file exports (for context building)
   */
  getExports(workflowId: string, path: string): string[] {
    const graph = this.graphs.get(workflowId);
    return graph?.nodes.get(path)?.exports || [];
  }

  // ============ EXTRACTION BY CATEGORY ============

  private extractExports(content: string, path: string, category: ProjectCategory): string[] {
    switch (category) {
      case 'development':
        return this.extractCodeExports(content, path);
      case 'finance':
        return this.extractFinancialExports(content);
      case 'marketing':
        return this.extractMarketingExports(content);
      default:
        return this.extractDocumentExports(content);
    }
  }

  private extractCodeExports(content: string, path: string): string[] {
    const exports: string[] = [];

    // ES6 exports
    const namedExports = content.match(/export\s+(?:const|let|var|function|class|interface|type|enum)\s+(\w+)/g) || [];
    for (const match of namedExports) {
      const name = match.match(/(\w+)$/)?.[1];
      if (name) exports.push(name);
    }

    // Default exports
    if (/export\s+default/.test(content)) {
      // Use filename as export name for default
      const fileName = path.split('/').pop()?.replace(/\.\w+$/, '') || 'default';
      exports.push(fileName);
    }

    // CommonJS exports
    const moduleExports = content.match(/module\.exports\s*=\s*{([^}]+)}/);
    if (moduleExports) {
      const names = moduleExports[1].match(/\b\w+\b/g) || [];
      exports.push(...names);
    }

    return exports;
  }

  private extractFinancialExports(content: string): string[] {
    const exports: string[] = [];

    // Key metrics (usually defined with specific formatting)
    const metrics = content.match(/\*\*([^*]+)\*\*:\s*[\$€£]?[\d,]+/g) || [];
    for (const match of metrics) {
      const name = match.match(/\*\*([^*]+)\*\*/)?.[1];
      if (name) exports.push(name.toLowerCase().replace(/\s+/g, '_'));
    }

    // Assumptions
    const assumptions = content.match(/(?:^|\n)[-*]\s*([^:]+):\s*.+(?:assumed|estimated|projected)/gi) || [];
    for (const match of assumptions) {
      const name = match.match(/[-*]\s*([^:]+)/)?.[1];
      if (name) exports.push(`assumption_${name.toLowerCase().replace(/\s+/g, '_')}`);
    }

    // Section headers that define something
    const definitions = content.match(/^##\s+(.+(?:Model|Projection|Forecast|Analysis))/gim) || [];
    for (const match of definitions) {
      const name = match.replace(/^##\s+/, '');
      exports.push(name.toLowerCase().replace(/\s+/g, '_'));
    }

    return exports;
  }

  private extractMarketingExports(content: string): string[] {
    const exports: string[] = [];

    // Campaign elements
    const headlines = content.match(/(?:headline|tagline|slogan):\s*"([^"]+)"/gi) || [];
    headlines.forEach((_, i) => exports.push(`headline_${i + 1}`));

    // CTAs
    const ctas = content.match(/(?:cta|call.to.action):\s*"([^"]+)"/gi) || [];
    ctas.forEach((_, i) => exports.push(`cta_${i + 1}`));

    // Audience segments
    const segments = content.match(/##\s*(?:Target\s+)?Audience[:\s]+([^\n]+)/gi) || [];
    for (const match of segments) {
      exports.push('target_audience');
    }

    return exports;
  }

  private extractDocumentExports(content: string): string[] {
    const exports: string[] = [];

    // Major section headers
    const sections = content.match(/^##\s+(.+)/gm) || [];
    for (const match of sections) {
      const name = match.replace(/^##\s+/, '').toLowerCase().replace(/\s+/g, '_');
      exports.push(`section_${name}`);
    }

    // Defined terms (often bolded or in definition lists)
    const definitions = content.match(/\*\*([^*]+)\*\*\s*[-:]/g) || [];
    for (const match of definitions) {
      const term = match.match(/\*\*([^*]+)\*\*/)?.[1];
      if (term) exports.push(`term_${term.toLowerCase().replace(/\s+/g, '_')}`);
    }

    return exports;
  }

  private extractImports(content: string, path: string, category: ProjectCategory): string[] {
    if (category === 'development') {
      const imports: string[] = [];

      // ES6 imports
      const esImports = content.match(/import\s+(?:{([^}]+)}|(\w+))\s+from\s+['"]([^'"]+)['"]/g) || [];
      for (const match of esImports) {
        const names = match.match(/{([^}]+)}/)?.[1] || match.match(/import\s+(\w+)/)?.[1];
        if (names) {
          imports.push(...names.split(',').map(n => n.trim()));
        }
      }

      // require()
      const requires = content.match(/require\s*\(\s*['"]([^'"]+)['"]\s*\)/g) || [];
      for (const match of requires) {
        const path = match.match(/['"]([^'"]+)['"]/)?.[1];
        if (path && !path.startsWith('.')) {
          imports.push(path);
        }
      }

      return imports;
    }

    // For documents, look for cross-references
    return this.extractReferences(content, category);
  }

  private extractReferences(content: string, category: ProjectCategory): string[] {
    const refs: string[] = [];

    // Markdown links
    const links = content.match(/\[([^\]]+)\]\(([^)]+)\)/g) || [];
    for (const match of links) {
      const target = match.match(/\(([^)]+)\)/)?.[1];
      if (target && !target.startsWith('http')) {
        refs.push(target);
      }
    }

    // "See X" or "Refer to X" patterns
    const seeRefs = content.match(/(?:see|refer to|as (?:defined|described) in)\s+(?:the\s+)?["']?([^"'\n,]+)["']?/gi) || [];
    for (const match of seeRefs) {
      const ref = match.match(/(?:see|refer to|in)\s+(?:the\s+)?["']?([^"'\n,]+)["']?/i)?.[1];
      if (ref) refs.push(ref.toLowerCase().replace(/\s+/g, '_'));
    }

    return refs;
  }
}
```

---

### 8.0.4 Smart Context Builder Service

Builds optimal context for agents using all the above services.

```typescript
// apps/api/src/modules/context/smart-context-builder.service.ts

interface SmartContext {
  summary: string;              // High-level overview of project so far
  relevantChunks: string[];     // Semantically relevant content
  directDependencies: string;   // What this file will import/reference
  styleGuide: string;           // Extracted style patterns
  tokenCount: number;           // Estimated tokens used
}

interface ContextOptions {
  maxTokens: number;
  targetFile?: string;
  query?: string;
  includeStyle: boolean;
  includeDependencies: boolean;
}

@Injectable()
export class SmartContextBuilderService {
  constructor(
    private readonly embeddings: ContentEmbeddingService,
    private readonly styleTracker: StyleTrackerService,
    private readonly dependencyGraph: DependencyGraphService,
    private readonly workflowOptimizer: WorkflowOptimizerService,
  ) {}

  /**
   * Build intelligent context for an agent
   */
  async buildContext(
    workflowId: string,
    generatedFiles: Map<string, string>,
    category: ProjectCategory,
    options: ContextOptions,
  ): Promise<SmartContext> {
    const { maxTokens, targetFile, query, includeStyle, includeDependencies } = options;

    let remainingTokens = maxTokens;
    const context: SmartContext = {
      summary: '',
      relevantChunks: [],
      directDependencies: '',
      styleGuide: '',
      tokenCount: 0,
    };

    // 1. Style guide (if enabled) - usually ~500 tokens
    if (includeStyle && generatedFiles.size >= 2) {
      const files = Array.from(generatedFiles.entries()).map(([path, content]) => ({ path, content }));
      const profile = this.styleTracker.analyzeStyle(files, category);
      context.styleGuide = this.styleTracker.generateStylePrompt(profile);

      const styleTokens = this.workflowOptimizer.estimateTokens(context.styleGuide);
      remainingTokens -= styleTokens;
    }

    // 2. Direct dependencies (if file specified) - usually ~1000 tokens
    if (includeDependencies && targetFile) {
      const deps = this.dependencyGraph.getDependencies(workflowId, targetFile);

      if (deps.length > 0) {
        const depContent: string[] = [];

        for (const dep of deps) {
          const exports = this.dependencyGraph.getExports(workflowId, dep);
          const fullContent = generatedFiles.get(dep);

          if (exports.length > 0 && fullContent) {
            // Include only the exports section, not full file
            depContent.push(`// From ${dep}:\n// Exports: ${exports.join(', ')}`);

            // If small enough, include interface/type definitions
            const interfaces = this.extractInterfaces(fullContent);
            if (interfaces.length > 0) {
              depContent.push(interfaces.join('\n'));
            }
          }
        }

        context.directDependencies = depContent.join('\n\n');
        const depTokens = this.workflowOptimizer.estimateTokens(context.directDependencies);
        remainingTokens -= depTokens;
      }
    }

    // 3. Semantic search for relevant chunks - use remaining budget
    if (query && remainingTokens > 500) {
      const searchResults = await this.embeddings.search(workflowId, query, {
        limit: 10,
        // Prefer chunks that are most likely to be helpful
        chunkTypes: this.getRelevantChunkTypes(category, targetFile),
      });

      for (const result of searchResults) {
        const chunkTokens = this.workflowOptimizer.estimateTokens(result.content);

        if (chunkTokens <= remainingTokens) {
          context.relevantChunks.push(
            `// From ${result.filePath} (${result.chunkType}):\n${result.content}`
          );
          remainingTokens -= chunkTokens;
        }
      }
    }

    // 4. Project summary - fill remaining space
    context.summary = this.buildSummary(generatedFiles, category, remainingTokens);

    context.tokenCount = maxTokens - remainingTokens +
      this.workflowOptimizer.estimateTokens(context.summary);

    return context;
  }

  /**
   * Build a compact summary of the project
   */
  private buildSummary(
    files: Map<string, string>,
    category: ProjectCategory,
    maxTokens: number,
  ): string {
    const sections: string[] = [];

    // Group files by type/folder
    const filesByFolder = new Map<string, string[]>();
    for (const path of files.keys()) {
      const folder = path.split('/').slice(0, -1).join('/') || 'root';
      if (!filesByFolder.has(folder)) {
        filesByFolder.set(folder, []);
      }
      filesByFolder.get(folder)!.push(path.split('/').pop()!);
    }

    // Build structure overview
    sections.push('**Project Structure:**');
    for (const [folder, fileList] of filesByFolder) {
      sections.push(`- ${folder}/: ${fileList.join(', ')}`);
    }

    // Category-specific summary
    switch (category) {
      case 'development':
        sections.push(this.buildCodeSummary(files));
        break;
      case 'finance':
        sections.push(this.buildFinanceSummary(files));
        break;
      case 'marketing':
        sections.push(this.buildMarketingSummary(files));
        break;
      default:
        sections.push(this.buildDocumentSummary(files));
    }

    // Truncate if too long
    let summary = sections.join('\n');
    while (this.workflowOptimizer.estimateTokens(summary) > maxTokens && summary.length > 100) {
      // Remove last section
      const lastNewline = summary.lastIndexOf('\n');
      summary = summary.slice(0, lastNewline);
    }

    return summary;
  }

  private buildCodeSummary(files: Map<string, string>): string {
    const exports: string[] = [];

    for (const [path, content] of files) {
      const fileExports = content.match(/export\s+(?:const|function|class|interface)\s+(\w+)/g) || [];
      if (fileExports.length > 0) {
        const names = fileExports.map(e => e.match(/(\w+)$/)?.[1]).filter(Boolean);
        exports.push(`- ${path}: ${names.join(', ')}`);
      }
    }

    return exports.length > 0 ? `\n**Exports:**\n${exports.join('\n')}` : '';
  }

  private buildFinanceSummary(files: Map<string, string>): string {
    const metrics: string[] = [];

    for (const content of files.values()) {
      const foundMetrics = content.match(/(?:Revenue|Cost|Profit|EBITDA|ROI).*?[\$€£][\d,.]+/gi) || [];
      metrics.push(...foundMetrics.slice(0, 3));
    }

    return metrics.length > 0 ? `\n**Key Metrics:**\n${metrics.map(m => `- ${m}`).join('\n')}` : '';
  }

  private buildMarketingSummary(files: Map<string, string>): string {
    const elements: string[] = [];

    for (const content of files.values()) {
      // Find headlines
      const headlines = content.match(/(?:headline|tagline):\s*"([^"]+)"/gi) || [];
      if (headlines.length > 0) {
        elements.push(`Headlines: ${headlines.length}`);
      }

      // Find audience
      if (/target\s+audience/i.test(content)) {
        elements.push('Target audience defined');
      }
    }

    return elements.length > 0 ? `\n**Campaign Elements:**\n${elements.map(e => `- ${e}`).join('\n')}` : '';
  }

  private buildDocumentSummary(files: Map<string, string>): string {
    const sections: string[] = [];

    for (const content of files.values()) {
      const headers = content.match(/^##\s+(.+)/gm) || [];
      sections.push(...headers.slice(0, 5).map(h => h.replace(/^##\s+/, '')));
    }

    return sections.length > 0 ? `\n**Sections:**\n${sections.map(s => `- ${s}`).join('\n')}` : '';
  }

  private extractInterfaces(content: string): string[] {
    const interfaces: string[] = [];
    const interfacePattern = /(?:export\s+)?(?:interface|type)\s+\w+\s*[={][^}]+[};]/g;
    const matches = content.match(interfacePattern) || [];

    for (const match of matches.slice(0, 3)) { // Max 3 interfaces
      interfaces.push(match);
    }

    return interfaces;
  }

  private getRelevantChunkTypes(category: ProjectCategory, targetFile?: string): string[] | undefined {
    if (!targetFile) return undefined;

    const ext = targetFile.split('.').pop()?.toLowerCase();

    switch (category) {
      case 'development':
        // For components, look for other components and services
        if (ext === 'tsx' || ext === 'jsx') {
          return ['component', 'function', 'interface'];
        }
        // For services, look for models and other services
        if (targetFile.includes('service')) {
          return ['class', 'interface', 'function'];
        }
        return ['function', 'class', 'interface'];

      case 'finance':
        return ['metric', 'assumption', 'formula', 'projection'];

      case 'marketing':
        return ['headline', 'cta', 'value_prop', 'audience_segment'];

      default:
        return ['section', 'definition'];
    }
  }
}
```

---

## Database Schema Additions

```prisma
// Add to schema.prisma

model ContentChunk {
  id          String   @id @default(uuid())
  workflowId  String
  filePath    String
  chunkType   String   // function, class, section, metric, etc.
  content     String
  embedding   Unsupported("vector(1536)")?
  metadata    Json
  startLine   Int
  endLine     Int
  createdAt   DateTime @default(now())

  workflow    Workflow @relation(fields: [workflowId], references: [id], onDelete: Cascade)

  @@index([workflowId])
  @@index([chunkType])
}

model StyleProfile {
  id          String   @id @default(uuid())
  workflowId  String   @unique
  category    String
  codeStyle   Json?
  docStyle    Json?
  financeStyle Json?
  marketingStyle Json?
  terminology Json     @default("{}")
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  workflow    Workflow @relation(fields: [workflowId], references: [id], onDelete: Cascade)
}
```

---

## Integration Points

### In Chunked Execution Service

```typescript
// apps/api/src/modules/orchestrator/chunked-execution.service.ts

// After generating each file:
async processLayerWithConcurrency(...) {
  // ... existing code ...

  for (const result of chunkResults) {
    if (result.success) {
      // Index the generated content
      await this.contentEmbedding.indexContent(
        context.workflowId,
        result.path,
        result.content,
        category,
      );

      // Add to dependency graph
      this.dependencyGraph.addFile(
        context.workflowId,
        result.path,
        result.content,
        category,
      );

      // Update style profile (after first 2 files)
      if (generatedFiles.size >= 2 && !styleExtracted) {
        const profile = this.styleTracker.analyzeStyle(
          Array.from(generatedFiles.entries()).map(([path, content]) => ({ path, content })),
          category,
        );
        await this.saveStyleProfile(context.workflowId, profile);
        styleExtracted = true;
      }
    }
  }
}

// When building context for next file:
private async buildAgentContext(
  context: WorkflowContext,
  file: FileTask,
  generatedFiles: Map<string, string>,
  category: ProjectCategory,
): Promise<string> {
  const smartContext = await this.smartContextBuilder.buildContext(
    context.workflowId,
    generatedFiles,
    category,
    {
      maxTokens: optimization.maxContextTokens,
      targetFile: file.path,
      query: file.description,
      includeStyle: true,
      includeDependencies: true,
    },
  );

  return `
${smartContext.styleGuide}

## Project Summary
${smartContext.summary}

## Relevant Context
${smartContext.relevantChunks.join('\n\n')}

## Dependencies
${smartContext.directDependencies}
  `.trim();
}
```

---

## Implementation Phases

### Phase 8.0.1 - Style Tracker (Quick Win) ✅ COMPLETE
- [x] Create `StyleTrackerService`
- [x] Implement code style extraction
- [x] Implement document style extraction
- [x] Implement finance style extraction
- [x] Implement marketing style extraction
- [x] Integrate into chunked-execution after first 2 files
- [x] Generate style prompts for agents

**Files Created:**
- `apps/api/src/modules/context/style-tracker.service.ts` - Core service with category-specific style extraction
- `apps/api/src/modules/context/context.module.ts` - NestJS module

**Files Modified:**
- `apps/api/src/modules/orchestrator/orchestrator.module.ts` - Import ContextModule
- `apps/api/src/modules/orchestrator/chunked-execution.service.ts` - Integrate style tracking

### Phase 8.0.2 - Dependency Graph ✅ COMPLETE
- [x] Create `DependencyGraphService`
- [x] Implement code import/export tracking
- [x] Implement document reference tracking
- [x] Implement finance/marketing reference tracking
- [x] Add impact analysis methods
- [x] Integrate into chunked-execution

**Files Created:**
- `apps/api/src/modules/context/dependency-graph.service.ts` - Core service with category-specific export/import tracking

**Files Modified:**
- `apps/api/src/modules/context/context.module.ts` - Export DependencyGraphService
- `apps/api/src/modules/orchestrator/chunked-execution.service.ts` - Integrate dependency graph tracking

### Phase 8.0.3 - Content Embeddings ✅ COMPLETE
- [x] Create `ContentEmbeddingService`
- [x] Add `ContentChunk` model to Prisma (with ChunkType enum)
- [x] Implement smart chunking by category (code, finance, marketing, documents)
- [x] Add vector search (JSON embeddings with in-memory cosine similarity - pgvector ready)
- [x] Integrate into chunked-execution

**Files Created:**
- `apps/api/src/modules/context/content-embedding.service.ts` - Core service with:
  - Smart chunking by project category (development, finance, marketing, business, administration)
  - OpenAI text-embedding-3-small integration
  - Semantic search with cosine similarity
  - Related context retrieval for file generation
  - Fallback text search when embeddings unavailable

**Schema Changes:**
- Added `ChunkType` enum with category-specific types (code_function, code_class, fin_statement, mkt_headline, etc.)
- Added `ContentChunk` model with embedding storage, metadata, and hierarchical relationships

**Files Modified:**
- `apps/api/prisma/schema.prisma` - Added ChunkType enum and ContentChunk model
- `apps/api/src/modules/context/context.module.ts` - Export ContentEmbeddingService
- `apps/api/src/modules/orchestrator/chunked-execution.service.ts` - Index content after file generation, cleanup on workflow complete

### Phase 8.0.4 - Smart Context Builder ✅ COMPLETE
- [x] Create `SmartContextBuilderService`
- [x] Combine all services (StyleTracker, DependencyGraph, ContentEmbedding)
- [x] Integrate smart context building into chunked-execution
- [x] Add intelligent token budget allocation by project category

**Files Created:**
- `apps/api/src/modules/context/smart-context-builder.service.ts` - Core service with:
  - Token budget allocation by category (development, finance, marketing, business, administration)
  - Style section building from StyleTrackerService
  - Dependency section building from DependencyGraphService
  - Semantic search section from ContentEmbeddingService
  - Project summary building by category
  - Context formatting for agent prompts

**Files Modified:**
- `apps/api/src/modules/context/context.module.ts` - Export SmartContextBuilderService
- `apps/api/src/modules/orchestrator/chunked-execution.service.ts` - Added `buildSmartContext()` and `getSemanticContext()` methods

### Phase 8.0.5 - Existing Codebase Support (Future)
- [ ] Add codebase upload/indexing
- [ ] Git integration for cloning repos
- [ ] Incremental indexing
- [ ] Style extraction from existing code
- [ ] Scoped editing mode

---

## Success Metrics

| Metric | Target |
|--------|--------|
| Context token usage | -40% vs current |
| Style consistency score | >90% |
| Cross-file reference errors | -50% |
| Agent "I don't have context for X" | -70% |
| Large project (20+ files) success rate | >85% |

---

## Category-Specific Benefits

### Development
- Agents find relevant interfaces without full file context
- Consistent naming, formatting, import style
- Understand component relationships
- Know what's already exported

### Finance
- Consistent number formatting throughout
- Assumptions tracked and referenceable
- Metrics connected to their definitions
- Projections use same terminology

### Marketing
- Brand voice stays consistent
- CTAs follow established patterns
- Campaign elements connected
- Messaging aligned with audience

### Business/Administration
- Document structure consistent
- Terminology standardized
- Cross-references accurate
- Section formatting uniform

---

*Phase 8.0 enables both better new project generation AND future existing codebase support using the same infrastructure.*
