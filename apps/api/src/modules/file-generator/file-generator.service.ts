import { Injectable } from '@nestjs/common';
import archiver from 'archiver';
import { Readable } from 'stream';

export interface ParsedFile {
  path: string;
  content: string;
  language: string;
}

export interface ProjectFiles {
  files: ParsedFile[];
  readme: string;
  packageJson?: Record<string, unknown>;
}

@Injectable()
export class FileGeneratorService {
  /**
   * Parse code blocks from LLM output and extract files
   * Looks for patterns like:
   * - ```html:index.html (colon format - most common from agents)
   * - ### `src/App.tsx`
   * - **src/App.tsx**
   * - ```typescript filename="src/App.tsx"
   * - // src/App.tsx
   */
  parseCodeBlocks(content: string): ParsedFile[] {
    // Use a Map to store files - later occurrences REPLACE earlier ones
    // This is critical for iterative fix loops where fixes should override original broken code
    const fileMap = new Map<string, ParsedFile>();

    // Pattern 0a: Colon format - ```language:filepath (most common from agent output)
    // Matches: ```html:index.html, ```css:styles.css, ```javascript:script.js
    const colonPattern = /```(\w+):([a-zA-Z0-9_\-./]+)\n([\s\S]*?)```/gm;

    let match;
    while ((match = colonPattern.exec(content)) !== null) {
      const language = match[1];
      const path = match[2].trim();
      const code = match[3].trim();

      // Always update with latest version (fixes override original broken code)
      if (code.length > 10) {
        fileMap.set(path, { path, content: code, language });
      }
    }

    // Pattern 0b: ## File: `filename` or ## File: filename patterns (common in multi-agent output)
    // Matches: ## File: `index.html` followed by ```html code ```
    const fileHeaderPattern =
      /##\s*File:\s*`?([a-zA-Z0-9_\-./]+\.[a-zA-Z0-9]+)`?\s*\n+```(\w+)?\n([\s\S]*?)```/gm;

    while ((match = fileHeaderPattern.exec(content)) !== null) {
      const path = match[1].trim();
      const language = match[2] || this.detectLanguage(path);
      const code = match[3].trim();

      // Always update - later fixes override earlier broken code
      if (code.length > 10) {
        fileMap.set(path, { path, content: code, language });
      }
    }

    // Pattern 1: Markdown headers with file paths
    // ### `src/App.tsx` or ### src/App.tsx or **src/App.tsx**
    const headerPattern =
      /(?:###?\s*`?|^\*\*)([a-zA-Z0-9_\-./]+\.[a-zA-Z0-9]+)`?\*?\*?\s*\n```(\w+)?\n([\s\S]*?)```/gm;

    while ((match = headerPattern.exec(content)) !== null) {
      const path = match[1].trim();
      const language = match[2] || this.detectLanguage(path);
      const code = match[3].trim();

      // Always update - later fixes override earlier broken code
      if (code.length > 10) {
        fileMap.set(path, { path, content: code, language });
      }
    }

    // Pattern 2: Code blocks with filename attribute
    // ```typescript filename="src/App.tsx"
    const filenamePattern =
      /```(\w+)?\s+filename=["']([^"']+)["']\n([\s\S]*?)```/gm;

    while ((match = filenamePattern.exec(content)) !== null) {
      const language = match[1] || 'text';
      const path = match[2].trim();
      const code = match[3].trim();

      // Always update - later fixes override earlier broken code
      if (code.length > 10) {
        fileMap.set(path, { path, content: code, language });
      }
    }

    // Pattern 3: Comments at start of code block indicating file path
    // ```tsx
    // // src/App.tsx
    const commentPattern =
      /```(\w+)?\n\/\/\s*([a-zA-Z0-9_\-./]+\.[a-zA-Z0-9]+)\n([\s\S]*?)```/gm;

    while ((match = commentPattern.exec(content)) !== null) {
      const language = match[1] || 'text';
      const path = match[2].trim();
      const code = match[3].trim();

      // Always update - later fixes override earlier broken code
      if (code.length > 10) {
        fileMap.set(path, { path, content: code, language });
      }
    }

    // Pattern 4: File structure followed by code blocks
    // Look for file tree patterns and match subsequent code blocks
    const fileTreePattern =
      /```(?:text|plaintext|)?\n((?:[│├└─\s]*[a-zA-Z0-9_\-./]+\n)+)```/gm;
    const treeMatch = fileTreePattern.exec(content);

    if (treeMatch) {
      const fileTree = treeMatch[1];
      const fileNames = this.extractFileNamesFromTree(fileTree);

      // Now find code blocks that might correspond to these files
      const genericCodePattern = /```(\w+)\n([\s\S]*?)```/gm;
      const codeBlocks: { language: string; code: string }[] = [];

      let codeMatch;
      while ((codeMatch = genericCodePattern.exec(content)) !== null) {
        const lang = codeMatch[1];
        const code = codeMatch[2].trim();

        // Skip the file tree itself and very short blocks
        if (lang !== 'text' && lang !== 'plaintext' && code.length > 20) {
          codeBlocks.push({ language: lang, code });
        }
      }

      // Try to match code blocks to file names by extension
      for (const fileName of fileNames) {
        if (fileMap.has(fileName)) continue;

        const ext = fileName.split('.').pop()?.toLowerCase();
        const expectedLang = this.extensionToLanguage(ext || '');

        // Find a code block that matches this extension and hasn't been used
        const matchingBlock = codeBlocks.find((block) => {
          const blockLang = block.language.toLowerCase();
          return (
            blockLang === expectedLang ||
            (expectedLang === 'typescript' &&
              (blockLang === 'ts' || blockLang === 'tsx')) ||
            (expectedLang === 'javascript' &&
              (blockLang === 'js' || blockLang === 'jsx'))
          );
        });

        if (matchingBlock) {
          fileMap.set(fileName, {
            path: fileName,
            content: matchingBlock.code,
            language: matchingBlock.language,
          });

          // Remove used block
          const idx = codeBlocks.indexOf(matchingBlock);
          if (idx > -1) codeBlocks.splice(idx, 1);
        }
      }
    }

    // Pattern 5: Standalone complete HTML files (with DOCTYPE)
    // Auto-detect index.html when a complete HTML document is found
    // Use longest HTML doc (likely the fixed version)
    const htmlDocPattern =
      /```html\n(<!DOCTYPE html>[\s\S]*?<\/html>)\s*```/gim;
    const htmlMatches = [...content.matchAll(htmlDocPattern)];
    if (htmlMatches.length > 0 && !fileMap.has('index.html')) {
      // Use the longest (most complete) HTML document
      const longestHtml = htmlMatches.reduce((a, b) =>
        a[1].length > b[1].length ? a : b,
      );
      fileMap.set('index.html', {
        path: 'index.html',
        content: longestHtml[1].trim(),
        language: 'html',
      });
    }

    // Pattern 6: CSS blocks that appear to be complete stylesheets
    // Use longest CSS (likely the most complete/fixed version)
    if (!fileMap.has('styles.css') && !fileMap.has('style.css')) {
      const cssPattern = /```css\n([\s\S]{100,}?)```/gm;
      const cssMatches = [...content.matchAll(cssPattern)];
      if (cssMatches.length > 0) {
        // Use the longest CSS block as the main stylesheet
        const longestCss = cssMatches.reduce((a, b) =>
          a[1].length > b[1].length ? a : b,
        );
        fileMap.set('styles.css', {
          path: 'styles.css',
          content: longestCss[1].trim(),
          language: 'css',
        });
      }
    }

    // Pattern 7: JavaScript blocks that appear to be complete scripts
    // Use longest JS (likely the most complete/fixed version)
    if (!fileMap.has('script.js') && !fileMap.has('main.js')) {
      const jsPattern = /```(?:javascript|js)\n([\s\S]{50,}?)```/gm;
      const jsMatches = [...content.matchAll(jsPattern)];
      if (jsMatches.length > 0) {
        const longestJs = jsMatches.reduce((a, b) =>
          a[1].length > b[1].length ? a : b,
        );
        fileMap.set('script.js', {
          path: 'script.js',
          content: longestJs[1].trim(),
          language: 'javascript',
        });
      }
    }

    // Convert Map to array (preserving insertion order, but fixes override originals)
    const files = Array.from(fileMap.values());

    // Post-processing: Extract inline CSS/JS from HTML files into separate files
    // This handles cases where LLMs embed CSS/JS directly in HTML
    const extractedFiles = this.extractInlineAssets(files);

    // Post-processing: Add null-safety checks to JavaScript files
    // This prevents "Cannot read properties of null" errors
    return this.addDomSafetyChecks(extractedFiles);
  }

  /**
   * Extract inline <style> and <script> tags from HTML into separate files.
   * This improves code organization and makes StackBlitz preview work better.
   */
  private extractInlineAssets(files: ParsedFile[]): ParsedFile[] {
    const result: ParsedFile[] = [];
    const existingPaths = new Set(files.map((f) => f.path));

    for (const file of files) {
      if (file.language !== 'html' && !file.path.endsWith('.html')) {
        result.push(file);
        continue;
      }

      let htmlContent = file.content;
      let cssExtracted = '';
      let jsExtracted = '';

      // Extract inline <style> tags (but not external stylesheet links)
      const stylePattern = /<style[^>]*>([\s\S]*?)<\/style>/gi;
      const styleMatches = [...htmlContent.matchAll(stylePattern)];

      for (const match of styleMatches) {
        const cssContent = match[1].trim();
        // Only extract substantial CSS (more than just reset or basic styles)
        if (cssContent.length > 50) {
          cssExtracted += cssContent + '\n\n';
        }
      }

      // Extract inline <script> tags (but not external script refs or JSON/module scripts)
      const scriptPattern =
        /<script(?![^>]*(?:src=|type="application\/(?:json|ld\+json)"|type="module"))[^>]*>([\s\S]*?)<\/script>/gi;
      const scriptMatches = [...htmlContent.matchAll(scriptPattern)];

      for (const match of scriptMatches) {
        const jsContent = match[1].trim();
        // Only extract substantial JS (more than basic event handlers)
        if (jsContent.length > 30 && !jsContent.startsWith('{')) {
          jsExtracted += jsContent + '\n\n';
        }
      }

      // If we extracted CSS, create a styles.css file and update HTML
      if (
        cssExtracted.length > 50 &&
        !existingPaths.has('styles.css') &&
        !existingPaths.has('style.css')
      ) {
        result.push({
          path: 'styles.css',
          content: cssExtracted.trim(),
          language: 'css',
        });
        existingPaths.add('styles.css');

        // Replace inline styles with link to external stylesheet
        htmlContent = htmlContent.replace(stylePattern, '');

        // Add link tag if not present
        if (
          !htmlContent.includes('styles.css') &&
          htmlContent.includes('</head>')
        ) {
          htmlContent = htmlContent.replace(
            '</head>',
            '  <link rel="stylesheet" href="styles.css">\n  </head>',
          );
        }
      }

      // If we extracted JS, create a script.js file and update HTML
      if (
        jsExtracted.length > 30 &&
        !existingPaths.has('script.js') &&
        !existingPaths.has('main.js') &&
        !existingPaths.has('app.js')
      ) {
        result.push({
          path: 'script.js',
          content: jsExtracted.trim(),
          language: 'javascript',
        });
        existingPaths.add('script.js');

        // Replace inline scripts with reference to external script
        htmlContent = htmlContent.replace(scriptPattern, '');

        // Add script tag before </body> if not present
        if (
          !htmlContent.includes('script.js') &&
          htmlContent.includes('</body>')
        ) {
          htmlContent = htmlContent.replace(
            '</body>',
            '  <script src="script.js"></script>\n  </body>',
          );
        }
      }

      result.push({
        ...file,
        content: htmlContent,
      });
    }

    // Post-process: Remove orphan script/link references in HTML that point to non-existent files
    const finalPaths = new Set(result.map((f) => f.path));
    return result.map((file) => {
      if (file.language !== 'html' && !file.path.endsWith('.html')) {
        return file;
      }

      let content = file.content;

      // Check for script references to non-existent files
      const scriptRefPattern =
        /<script[^>]*\ssrc=["']([^"']+)["'][^>]*>\s*<\/script>/gi;
      content = content.replace(scriptRefPattern, (match, src) => {
        // Keep if it's an external URL or the file exists
        if (
          src.startsWith('http://') ||
          src.startsWith('https://') ||
          src.startsWith('//')
        ) {
          return match;
        }
        const scriptFile = src.split('/').pop() || src;
        if (finalPaths.has(scriptFile) || finalPaths.has(src)) {
          return match;
        }
        // Remove orphan reference
        return '';
      });

      // Check for link stylesheet references to non-existent files
      const linkRefPattern =
        /<link[^>]*\srel=["']stylesheet["'][^>]*\shref=["']([^"']+)["'][^>]*\/?>/gi;
      content = content.replace(linkRefPattern, (match, href) => {
        // Keep if it's an external URL or the file exists
        if (
          href.startsWith('http://') ||
          href.startsWith('https://') ||
          href.startsWith('//')
        ) {
          return match;
        }
        const cssFile = href.split('/').pop() || href;
        if (finalPaths.has(cssFile) || finalPaths.has(href)) {
          return match;
        }
        // Remove orphan reference
        return '';
      });

      // Clean up empty lines left by removals
      content = content.replace(/^\s*\n/gm, '\n').replace(/\n{3,}/g, '\n\n');

      return { ...file, content };
    });
  }

  /**
   * Add null-safety checks to JavaScript files to prevent
   * "Cannot read properties of null" errors when accessing DOM elements.
   * This is a safety net for LLM-generated code that may have unsafe DOM access.
   *
   * Strategy: Wrap code in DOMContentLoaded if it accesses DOM elements
   * but doesn't already have a DOMContentLoaded wrapper.
   */
  private addDomSafetyChecks(files: ParsedFile[]): ParsedFile[] {
    return files.map((file) => {
      // Only process JavaScript files
      if (file.language !== 'javascript' && !file.path.endsWith('.js')) {
        return file;
      }

      const content = file.content;

      // Skip if already has DOMContentLoaded wrapper
      if (content.includes('DOMContentLoaded')) {
        return file;
      }

      // Check if code accesses DOM elements
      const accessesDOM =
        content.includes('document.querySelector') ||
        content.includes('document.getElementById') ||
        content.includes('document.querySelectorAll') ||
        content.includes('document.getElementsBy');

      if (!accessesDOM) {
        // No DOM access, no changes needed
        return file;
      }

      // Wrap entire script in DOMContentLoaded to ensure DOM is ready
      const wrappedContent = `// DOM ready wrapper - ensures elements exist before accessing them
document.addEventListener('DOMContentLoaded', function() {
${content
  .split('\n')
  .map((line) => '  ' + line)
  .join('\n')}
});
`;

      return { ...file, content: wrappedContent };
    });
  }

  /**
   * Extract file names from ASCII file tree
   */
  private extractFileNamesFromTree(tree: string): string[] {
    const files: string[] = [];
    const lines = tree.split('\n');
    const pathStack: string[] = [];

    for (const line of lines) {
      // Remove tree characters and get the name
      const cleaned = line.replace(/[│├└─\s]/g, '').trim();
      if (!cleaned) continue;

      // Count depth by leading spaces/tree chars
      const depth = Math.floor((line.length - line.trimStart().length) / 2);

      // Adjust path stack to current depth
      while (pathStack.length > depth) {
        pathStack.pop();
      }

      // Check if it's a file (has extension) or directory
      if (cleaned.includes('.')) {
        const fullPath = [...pathStack, cleaned].join('/');
        files.push(fullPath);
      } else if (cleaned.endsWith('/') || !cleaned.includes('.')) {
        pathStack[depth] = cleaned.replace(/\/$/, '');
      }
    }

    return files;
  }

  /**
   * Detect language from file extension
   */
  private detectLanguage(path: string): string {
    const ext = path.split('.').pop()?.toLowerCase() || '';
    return this.extensionToLanguage(ext);
  }

  /**
   * Map file extension to language identifier
   */
  private extensionToLanguage(ext: string): string {
    const map: Record<string, string> = {
      ts: 'typescript',
      tsx: 'typescript',
      js: 'javascript',
      jsx: 'javascript',
      py: 'python',
      rb: 'ruby',
      go: 'go',
      rs: 'rust',
      java: 'java',
      kt: 'kotlin',
      swift: 'swift',
      cs: 'csharp',
      cpp: 'cpp',
      c: 'c',
      h: 'c',
      hpp: 'cpp',
      php: 'php',
      html: 'html',
      css: 'css',
      scss: 'scss',
      less: 'less',
      json: 'json',
      yaml: 'yaml',
      yml: 'yaml',
      xml: 'xml',
      md: 'markdown',
      sql: 'sql',
      sh: 'bash',
      bash: 'bash',
      zsh: 'bash',
      dockerfile: 'dockerfile',
      prisma: 'prisma',
      graphql: 'graphql',
      gql: 'graphql',
      vue: 'vue',
      svelte: 'svelte',
    };
    return map[ext] || 'text';
  }

  /**
   * Generate a README.md for the project
   */
  generateReadme(
    projectName: string,
    description: string,
    files: ParsedFile[],
  ): string {
    const hasPackageJson = files.some((f) => f.path === 'package.json');
    const hasRequirements = files.some((f) => f.path === 'requirements.txt');
    const hasPipfile = files.some((f) => f.path === 'Pipfile');
    const hasCargoToml = files.some((f) => f.path === 'Cargo.toml');
    const hasGoMod = files.some((f) => f.path === 'go.mod');

    let setupInstructions = '';

    if (hasPackageJson) {
      setupInstructions = `
## Setup

\`\`\`bash
# Install dependencies
npm install

# Run development server
npm run dev

# Build for production
npm run build
\`\`\`
`;
    } else if (hasRequirements || hasPipfile) {
      setupInstructions = `
## Setup

\`\`\`bash
# Create virtual environment
python -m venv venv
source venv/bin/activate  # On Windows: venv\\Scripts\\activate

# Install dependencies
pip install -r requirements.txt

# Run the application
python main.py
\`\`\`
`;
    } else if (hasCargoToml) {
      setupInstructions = `
## Setup

\`\`\`bash
# Build the project
cargo build

# Run the application
cargo run

# Run tests
cargo test
\`\`\`
`;
    } else if (hasGoMod) {
      setupInstructions = `
## Setup

\`\`\`bash
# Install dependencies
go mod download

# Run the application
go run .

# Build
go build
\`\`\`
`;
    }

    const fileList = files.map((f) => `- \`${f.path}\``).join('\n');

    return `# ${projectName}

${description}

## Project Structure

${fileList}
${setupInstructions}
## Generated by Governed AI

This project was autonomously generated by the Governed AI platform.

For more information, visit [Governed AI](https://governed.ai)
`;
  }

  /**
   * Create a zip archive of project files
   */
  async createZipArchive(
    projectName: string,
    files: ParsedFile[],
    readme: string,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const archive = archiver('zip', { zlib: { level: 9 } });
      const chunks: Buffer[] = [];

      archive.on('data', (chunk) => chunks.push(chunk));
      archive.on('end', () => resolve(Buffer.concat(chunks)));
      archive.on('error', reject);

      // Add README
      archive.append(readme, { name: `${projectName}/README.md` });

      // Add all files
      for (const file of files) {
        archive.append(file.content, { name: `${projectName}/${file.path}` });
      }

      archive.finalize();
    });
  }

  /**
   * Create a readable stream for streaming zip download
   */
  createZipStream(
    projectName: string,
    files: ParsedFile[],
    readme: string,
  ): Readable {
    const archive = archiver('zip', { zlib: { level: 9 } });

    // Add README
    archive.append(readme, { name: `${projectName}/README.md` });

    // Add all files
    for (const file of files) {
      archive.append(file.content, { name: `${projectName}/${file.path}` });
    }

    archive.finalize();

    return archive;
  }

  /**
   * Detect if the project is a Node.js project and generate package.json if missing
   */
  generatePackageJson(
    projectName: string,
    files: ParsedFile[],
  ): Record<string, unknown> | null {
    // Check if package.json already exists
    if (files.some((f) => f.path === 'package.json')) {
      return null;
    }

    // Check if it's a JS/TS project
    const hasJsTs = files.some((f) =>
      ['.js', '.jsx', '.ts', '.tsx', '.vue', '.svelte'].some((ext) =>
        f.path.endsWith(ext),
      ),
    );

    if (!hasJsTs) return null;

    // Detect framework based on imports in files
    const allContent = files.map((f) => f.content).join('\n');

    const dependencies: Record<string, string> = {};
    const devDependencies: Record<string, string> = {};

    // Helper to check for imports (ES6 and CommonJS)
    const hasImport = (pkg: string) => {
      return (
        allContent.includes(`from '${pkg}'`) ||
        allContent.includes(`from "${pkg}"`) ||
        allContent.includes(`require('${pkg}')`) ||
        allContent.includes(`require("${pkg}")`)
      );
    };

    // React
    if (hasImport('react')) {
      dependencies['react'] = '^18.2.0';
      dependencies['react-dom'] = '^18.2.0';
    }

    // Next.js
    if (
      hasImport('next') ||
      allContent.includes('getServerSideProps') ||
      allContent.includes('getStaticProps')
    ) {
      dependencies['next'] = '^14.0.0';
      if (!dependencies['react']) {
        dependencies['react'] = '^18.2.0';
        dependencies['react-dom'] = '^18.2.0';
      }
    }

    // Vue.js
    if (hasImport('vue') || files.some((f) => f.path.endsWith('.vue'))) {
      dependencies['vue'] = '^3.4.0';
      devDependencies['@vitejs/plugin-vue'] = '^5.0.0';
    }

    // Svelte
    if (hasImport('svelte') || files.some((f) => f.path.endsWith('.svelte'))) {
      dependencies['svelte'] = '^4.0.0';
      devDependencies['@sveltejs/vite-plugin-svelte'] = '^3.0.0';
    }

    // Express
    if (hasImport('express')) {
      dependencies['express'] = '^4.18.0';
    }

    // Fastify
    if (hasImport('fastify')) {
      dependencies['fastify'] = '^4.0.0';
    }

    // Common React libraries
    if (hasImport('react-router') || hasImport('react-router-dom')) {
      dependencies['react-router-dom'] = '^6.0.0';
    }
    if (hasImport('@tanstack/react-query') || hasImport('react-query')) {
      dependencies['@tanstack/react-query'] = '^5.0.0';
    }
    if (hasImport('zustand')) {
      dependencies['zustand'] = '^4.0.0';
    }
    if (hasImport('axios')) {
      dependencies['axios'] = '^1.6.0';
    }
    if (hasImport('framer-motion')) {
      dependencies['framer-motion'] = '^11.0.0';
    }

    // UI Libraries
    if (hasImport('@radix-ui') || allContent.includes('@radix-ui/')) {
      // Add common Radix components
      dependencies['@radix-ui/react-dialog'] = '^1.0.0';
      dependencies['@radix-ui/react-dropdown-menu'] = '^2.0.0';
      dependencies['@radix-ui/react-slot'] = '^1.0.0';
    }
    if (hasImport('lucide-react')) {
      dependencies['lucide-react'] = '^0.300.0';
    }
    if (hasImport('class-variance-authority') || allContent.includes('cva(')) {
      dependencies['class-variance-authority'] = '^0.7.0';
    }
    if (hasImport('clsx') || allContent.includes('clsx(')) {
      dependencies['clsx'] = '^2.0.0';
    }
    if (hasImport('tailwind-merge')) {
      dependencies['tailwind-merge'] = '^2.0.0';
    }

    // TypeScript
    const isTypeScript = files.some(
      (f) => f.path.endsWith('.ts') || f.path.endsWith('.tsx'),
    );
    if (isTypeScript) {
      devDependencies['typescript'] = '^5.3.0';
      devDependencies['@types/node'] = '^20.0.0';

      if (dependencies['react']) {
        devDependencies['@types/react'] = '^18.2.0';
        devDependencies['@types/react-dom'] = '^18.2.0';
      }
      if (dependencies['express']) {
        devDependencies['@types/express'] = '^4.17.0';
        devDependencies['ts-node'] = '^10.9.0';
      }
    }

    // Tailwind
    if (
      allContent.includes('className=') &&
      allContent.match(/className="[^"]*(?:flex|grid|p-|m-|text-|bg-|w-|h-)/)
    ) {
      devDependencies['tailwindcss'] = '^3.4.0';
      devDependencies['autoprefixer'] = '^10.4.0';
      devDependencies['postcss'] = '^8.4.0';
    }

    // Build scripts based on framework
    const scripts: Record<string, string> = {};

    if (dependencies['next']) {
      scripts['dev'] = 'next dev';
      scripts['build'] = 'next build';
      scripts['start'] = 'next start';
      scripts['lint'] = 'next lint';
    } else if (dependencies['vue']) {
      scripts['dev'] = 'vite';
      scripts['build'] = 'vite build';
      scripts['preview'] = 'vite preview';
      devDependencies['vite'] = '^5.0.0';
    } else if (dependencies['svelte']) {
      scripts['dev'] = 'vite';
      scripts['build'] = 'vite build';
      scripts['preview'] = 'vite preview';
      devDependencies['vite'] = '^5.0.0';
    } else if (dependencies['react']) {
      scripts['dev'] = 'vite';
      scripts['build'] = 'vite build';
      scripts['preview'] = 'vite preview';
      devDependencies['vite'] = '^5.0.0';
      devDependencies['@vitejs/plugin-react'] = '^4.2.0';
    } else if (dependencies['express'] || dependencies['fastify']) {
      if (isTypeScript) {
        scripts['dev'] = 'ts-node src/index.ts';
        scripts['build'] = 'tsc';
        scripts['start'] = 'node dist/index.js';
      } else {
        scripts['dev'] = 'node --watch src/index.js';
        scripts['start'] = 'node src/index.js';
      }
    } else {
      // Generic JS/TS project
      if (isTypeScript) {
        scripts['build'] = 'tsc';
        scripts['start'] = 'node dist/index.js';
      } else {
        scripts['start'] = 'node index.js';
      }
    }

    // Remove packages that don't work in StackBlitz WebContainer environment
    // These require browser APIs (DOMMatrix, Canvas, etc.) that aren't available
    const stackblitzBlocklist = [
      'pdfjs-dist',
      'pdf.js',
      'canvas',
      'node-canvas',
      'jsdom',
      'puppeteer',
      'playwright',
      'sharp', // Uses native binaries
      'bcrypt', // Uses native binaries
      'sqlite3', // Uses native binaries
    ];

    for (const blockedPkg of stackblitzBlocklist) {
      delete dependencies[blockedPkg];
      delete devDependencies[blockedPkg];
    }

    // Clean up empty objects
    const pkg: Record<string, unknown> = {
      name: projectName
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, ''),
      version: '1.0.0',
      private: true,
      type: 'module',
      scripts,
    };

    if (Object.keys(dependencies).length > 0) {
      pkg.dependencies = dependencies;
    }
    if (Object.keys(devDependencies).length > 0) {
      pkg.devDependencies = devDependencies;
    }

    return pkg;
  }

  /**
   * Validates and sanitizes a file path
   */
  sanitizeFilePath(path: string): string | null {
    const MAX_PATH_LENGTH = 255;
    const INVALID_CHARS = /[<>:"|?*\x00-\x1f]/g;
    const RESERVED_NAMES = [
      'CON',
      'PRN',
      'AUX',
      'NUL',
      'COM1',
      'COM2',
      'COM3',
      'COM4',
      'COM5',
      'COM6',
      'COM7',
      'COM8',
      'COM9',
      'LPT1',
      'LPT2',
      'LPT3',
      'LPT4',
      'LPT5',
      'LPT6',
      'LPT7',
      'LPT8',
      'LPT9',
    ];

    // Normalize path
    let sanitized = path
      .replace(/\\/g, '/') // Convert backslashes
      .replace(/^\/+/, '') // Remove leading slashes
      .replace(/\/+/g, '/') // Remove duplicate slashes
      .trim();

    // Check for path traversal
    if (sanitized.includes('..')) {
      return null;
    }

    // Check length
    if (sanitized.length === 0 || sanitized.length > MAX_PATH_LENGTH) {
      return null;
    }

    // Check for invalid characters
    if (INVALID_CHARS.test(sanitized)) {
      sanitized = sanitized.replace(INVALID_CHARS, '_');
    }

    // Check for reserved names (Windows compatibility)
    const basename = sanitized.split('/').pop()?.split('.')[0]?.toUpperCase();
    if (basename && RESERVED_NAMES.includes(basename)) {
      return null;
    }

    return sanitized;
  }

  /**
   * Validates file content size
   */
  validateFileSize(
    content: string,
    maxSizeBytes: number = 10 * 1024 * 1024,
  ): boolean {
    // 10MB default limit
    return Buffer.byteLength(content, 'utf8') <= maxSizeBytes;
  }
}
