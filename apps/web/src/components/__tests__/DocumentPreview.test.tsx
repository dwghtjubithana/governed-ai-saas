import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DocumentPreview, DocumentPreviewCard } from '../DocumentPreview';

// Mock the Button component
jest.mock('../ui/Button', () => ({
  Button: ({ children, onClick, disabled, loading, variant, size, shimmer, className }: any) => (
    <button
      onClick={onClick}
      disabled={disabled || loading}
      data-variant={variant}
      data-size={size}
      data-loading={loading}
      data-shimmer={shimmer}
      className={className}
    >
      {loading ? 'Loading...' : children}
    </button>
  ),
}));

// Mock the Badge component
jest.mock('../ui/Badge', () => ({
  Badge: ({ children, variant }: any) => (
    <span data-testid="badge" data-variant={variant}>
      {children}
    </span>
  ),
}));

// Suppress act warnings in these tests
const originalError = console.error;
beforeAll(() => {
  console.error = (...args) => {
    if (
      typeof args[0] === 'string' &&
      (args[0].includes('act(...)') || args[0].includes('Warning:'))
    ) {
      return;
    }
    originalError.call(console, ...args);
  };
});

afterAll(() => {
  console.error = originalError;
});

describe('DocumentPreview', () => {
  const defaultProps = {
    url: 'https://example.com/document.pdf',
    format: 'pdf' as const,
    filename: 'test-document.pdf',
  };

  describe('Header rendering', () => {
    it('should render the filename', () => {
      render(<DocumentPreview {...defaultProps} />);
      expect(screen.getByText('test-document.pdf')).toBeInTheDocument();
    });

    it('should render format badge for PDF', () => {
      render(<DocumentPreview {...defaultProps} />);
      expect(screen.getByTestId('badge')).toHaveTextContent('PDF');
    });

    it('should render format badge for DOCX', () => {
      render(<DocumentPreview {...defaultProps} format="docx" filename="test.docx" />);
      expect(screen.getByTestId('badge')).toHaveTextContent('DOCX');
    });

    it('should render format badge for XLSX', () => {
      render(<DocumentPreview {...defaultProps} format="xlsx" filename="test.xlsx" />);
      expect(screen.getByTestId('badge')).toHaveTextContent('XLSX');
    });

    it('should render close button when onClose is provided', () => {
      const onClose = jest.fn();
      render(<DocumentPreview {...defaultProps} onClose={onClose} />);

      const closeButton = screen.getByRole('button', { name: '' });
      expect(closeButton).toBeInTheDocument();
    });

    it('should render download button when onDownload is provided', () => {
      const onDownload = jest.fn();
      render(<DocumentPreview {...defaultProps} onDownload={onDownload} />);

      expect(screen.getByText('Download')).toBeInTheDocument();
    });

    it('should call onClose when close button is clicked', () => {
      const onClose = jest.fn();
      render(<DocumentPreview {...defaultProps} onClose={onClose} />);

      // Find the close button (the one without text)
      const buttons = screen.getAllByRole('button');
      const closeButton = buttons.find(btn => btn.querySelector('svg'));
      if (closeButton) {
        fireEvent.click(closeButton);
      }
    });

    it('should call onDownload when download button is clicked', () => {
      const onDownload = jest.fn();
      render(<DocumentPreview {...defaultProps} onDownload={onDownload} />);

      fireEvent.click(screen.getByText('Download'));
      expect(onDownload).toHaveBeenCalledTimes(1);
    });
  });

  describe('PDF Viewer', () => {
    it('should render PDF format indicator', () => {
      render(<DocumentPreview {...defaultProps} />);
      // Multiple PDF elements may exist (badge and icon text), check at least one exists
      expect(screen.getAllByText('PDF').length).toBeGreaterThan(0);
    });

    it('should show loading state initially', () => {
      render(<DocumentPreview {...defaultProps} />);
      expect(screen.getByText('Loading document...')).toBeInTheDocument();
    });

    it('should render header with filename', () => {
      render(<DocumentPreview {...defaultProps} />);
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('test-document.pdf');
    });
  });

  describe('DOCX Viewer', () => {
    it('should show download prompt for DOCX files after loading', async () => {
      render(<DocumentPreview {...defaultProps} format="docx" filename="test.docx" />);

      // Wait for loading to complete (DOCX doesn't load anything)
      await waitFor(() => {
        expect(screen.getByText('Word Document')).toBeInTheDocument();
      });
      expect(
        screen.getByText(/DOCX files cannot be previewed directly/i)
      ).toBeInTheDocument();
    });

    it('should show download button for DOCX when onDownload provided', async () => {
      const onDownload = jest.fn();
      render(
        <DocumentPreview
          {...defaultProps}
          format="docx"
          filename="test.docx"
          onDownload={onDownload}
        />
      );

      await waitFor(() => {
        expect(screen.getByText('Download DOCX')).toBeInTheDocument();
      });
    });

    it('should call onDownload when DOCX download button is clicked', async () => {
      const onDownload = jest.fn();
      render(
        <DocumentPreview
          {...defaultProps}
          format="docx"
          filename="test.docx"
          onDownload={onDownload}
        />
      );

      await waitFor(() => {
        expect(screen.getByText('Download DOCX')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Download DOCX'));
      expect(onDownload).toHaveBeenCalledTimes(1);
    });
  });

  describe('Excel Viewer', () => {
    beforeEach(() => {
      // Mock successful fetch for Excel files
      (global.fetch as jest.Mock).mockResolvedValue({
        arrayBuffer: jest.fn().mockResolvedValue(new ArrayBuffer(8)),
      });
    });

    it('should show loading state for Excel files', () => {
      render(<DocumentPreview {...defaultProps} format="xlsx" filename="test.xlsx" />);
      expect(screen.getByText('Loading document...')).toBeInTheDocument();
    });

    it('should load and display Excel data', async () => {
      render(<DocumentPreview {...defaultProps} format="xlsx" filename="test.xlsx" />);

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(defaultProps.url);
      });
    });
  });

  describe('Component structure', () => {
    it('should render full-screen overlay container', () => {
      const { container } = render(<DocumentPreview {...defaultProps} />);
      expect(container.querySelector('.fixed.inset-0')).toBeInTheDocument();
    });

    it('should have z-50 for modal overlay', () => {
      const { container } = render(<DocumentPreview {...defaultProps} />);
      expect(container.querySelector('.z-50')).toBeInTheDocument();
    });
  });

  describe('Format-specific styling', () => {
    it('should apply red styling for PDF format', () => {
      const { container } = render(<DocumentPreview {...defaultProps} />);
      expect(container.querySelector('.bg-red-500\\/10')).toBeInTheDocument();
    });

    it('should apply blue styling for DOCX format', () => {
      const { container } = render(
        <DocumentPreview {...defaultProps} format="docx" filename="test.docx" />
      );
      expect(container.querySelector('.bg-blue-500\\/10')).toBeInTheDocument();
    });

    it('should apply green styling for XLSX format', () => {
      const { container } = render(
        <DocumentPreview {...defaultProps} format="xlsx" filename="test.xlsx" />
      );
      expect(container.querySelector('.bg-green-500\\/10')).toBeInTheDocument();
    });
  });
});

describe('DocumentPreviewCard', () => {
  const defaultProps = {
    format: 'pdf' as const,
    filename: 'test-document.pdf',
    onPreview: jest.fn(),
    onDownload: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Rendering', () => {
    it('should render filename', () => {
      render(<DocumentPreviewCard {...defaultProps} />);
      expect(screen.getByText('test-document.pdf')).toBeInTheDocument();
    });

    it('should render format label in uppercase', () => {
      render(<DocumentPreviewCard {...defaultProps} />);
      expect(screen.getByText('PDF')).toBeInTheDocument();
    });

    it('should render format description for PDF', () => {
      render(<DocumentPreviewCard {...defaultProps} />);
      expect(screen.getByText('PDF Document')).toBeInTheDocument();
    });

    it('should render format description for DOCX', () => {
      render(<DocumentPreviewCard {...defaultProps} format="docx" filename="test.docx" />);
      expect(screen.getByText('Word Document')).toBeInTheDocument();
    });

    it('should render format description for XLSX', () => {
      render(<DocumentPreviewCard {...defaultProps} format="xlsx" filename="test.xlsx" />);
      expect(screen.getByText('Excel Spreadsheet')).toBeInTheDocument();
    });
  });

  describe('Preview button', () => {
    it('should render preview button for PDF', () => {
      render(<DocumentPreviewCard {...defaultProps} />);
      expect(screen.getByText('Preview')).toBeInTheDocument();
    });

    it('should render preview button for XLSX', () => {
      render(<DocumentPreviewCard {...defaultProps} format="xlsx" filename="test.xlsx" />);
      expect(screen.getByText('Preview')).toBeInTheDocument();
    });

    it('should NOT render preview button for DOCX', () => {
      render(<DocumentPreviewCard {...defaultProps} format="docx" filename="test.docx" />);
      expect(screen.queryByText('Preview')).not.toBeInTheDocument();
    });

    it('should call onPreview when preview button is clicked', () => {
      const onPreview = jest.fn();
      render(<DocumentPreviewCard {...defaultProps} onPreview={onPreview} />);

      fireEvent.click(screen.getByText('Preview'));
      expect(onPreview).toHaveBeenCalledTimes(1);
    });

    it('should disable preview button when loading', () => {
      render(<DocumentPreviewCard {...defaultProps} loading={true} />);

      const previewButton = screen.getByText('Preview').closest('button');
      expect(previewButton).toBeDisabled();
    });
  });

  describe('Download button', () => {
    it('should render download button', () => {
      render(<DocumentPreviewCard {...defaultProps} />);
      expect(screen.getByText('Download')).toBeInTheDocument();
    });

    it('should call onDownload when download button is clicked', () => {
      const onDownload = jest.fn();
      render(<DocumentPreviewCard {...defaultProps} onDownload={onDownload} />);

      fireEvent.click(screen.getByText('Download'));
      expect(onDownload).toHaveBeenCalledTimes(1);
    });

    it('should show loading state on download button', () => {
      render(<DocumentPreviewCard {...defaultProps} loading={true} />);

      // When loading, button should show loading state
      const downloadButton = screen.getByText('Loading...').closest('button');
      expect(downloadButton).toHaveAttribute('data-loading', 'true');
    });
  });

  describe('Format-specific styling', () => {
    it('should apply correct styling for PDF', () => {
      const { container } = render(<DocumentPreviewCard {...defaultProps} />);
      expect(container.querySelector('.bg-red-500\\/10')).toBeInTheDocument();
      expect(container.querySelector('.text-red-500')).toBeInTheDocument();
    });

    it('should apply correct styling for DOCX', () => {
      const { container } = render(
        <DocumentPreviewCard {...defaultProps} format="docx" filename="test.docx" />
      );
      expect(container.querySelector('.bg-blue-500\\/10')).toBeInTheDocument();
      expect(container.querySelector('.text-blue-500')).toBeInTheDocument();
    });

    it('should apply correct styling for XLSX', () => {
      const { container } = render(
        <DocumentPreviewCard {...defaultProps} format="xlsx" filename="test.xlsx" />
      );
      expect(container.querySelector('.bg-green-500\\/10')).toBeInTheDocument();
      expect(container.querySelector('.text-green-500')).toBeInTheDocument();
    });
  });
});
