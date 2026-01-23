import '@testing-library/jest-dom';

// Mock react-pdf
jest.mock('react-pdf', () => ({
  Document: ({ children, onLoadSuccess, onLoadError }) => {
    // Simulate successful load
    if (onLoadSuccess) {
      setTimeout(() => onLoadSuccess({ numPages: 3 }), 0);
    }
    return <div data-testid="pdf-document">{children}</div>;
  },
  Page: ({ pageNumber, scale }) => (
    <div data-testid="pdf-page" data-page={pageNumber} data-scale={scale}>
      PDF Page {pageNumber}
    </div>
  ),
  pdfjs: {
    GlobalWorkerOptions: {},
    version: '3.0.0',
  },
}));

// Mock xlsx
jest.mock('xlsx', () => ({
  read: jest.fn(() => ({
    SheetNames: ['Sheet1', 'Sheet2'],
    Sheets: {
      Sheet1: {},
      Sheet2: {},
    },
  })),
  utils: {
    sheet_to_json: jest.fn(() => [
      ['Header1', 'Header2'],
      ['Data1', 'Data2'],
    ]),
  },
}));

// Mock fetch for Excel loading
global.fetch = jest.fn();

// Mock window.URL.createObjectURL
global.URL.createObjectURL = jest.fn(() => 'blob:mock-url');
global.URL.revokeObjectURL = jest.fn();

// Suppress console errors in tests (optional)
const originalError = console.error;
beforeAll(() => {
  console.error = (...args) => {
    if (
      typeof args[0] === 'string' &&
      args[0].includes('Warning: ReactDOM.render is no longer supported')
    ) {
      return;
    }
    originalError.call(console, ...args);
  };
});

afterAll(() => {
  console.error = originalError;
});
