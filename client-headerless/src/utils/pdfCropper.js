// src/utils/pdfCropper.js
import { PDFDocument } from 'pdf-lib';

/**
 * Crops a specific page of a PDF based on provided crop data.
 * @param {File} pdfFile - The PDF file to crop.
 * @param {number} pageNumber - The page number to crop (1-based).
 * @param {Object} cropData - Crop coordinates { x, y, width, height }.
 * @returns {Promise<Blob>} - The cropped PDF as a Blob.
 * @throws {Error} - If the page number or crop data is invalid.
 */
export async function cropPDF(pdfFile, pageNumber, cropData) {
  try {
    // Read the PDF file as an ArrayBuffer
    const arrayBuffer = await pdfFile.arrayBuffer();
    const srcDoc = await PDFDocument.load(arrayBuffer);

    // Validate page number
    const pageNum = parseInt(pageNumber, 10);
    if (pageNum < 1 || pageNum > srcDoc.getPageCount()) {
      throw new Error(`Invalid page number: ${pageNum}. PDF has ${srcDoc.getPageCount()} pages.`);
    }

    // Create a new PDF with only the selected page
    const pdfDoc = await PDFDocument.create();
    const [copiedPage] = await pdfDoc.copyPages(srcDoc, [pageNum - 1]);
    pdfDoc.addPage(copiedPage);

    // Get page and set crop box
    const page = pdfDoc.getPage(0);
    const { width, height } = page.getSize();

    // Convert canvas coordinates to PDF coordinates (PDF origin is bottom-left)
    const cropBox = {
      x: cropData.x,
      y: height - cropData.y - cropData.height, // Flip y-coordinate
      width: cropData.width,
      height: cropData.height,
    };

    // Validate crop box
    if (
      cropBox.x < 0 ||
      cropBox.y < 0 ||
      cropBox.x + cropBox.width > width ||
      cropBox.y + cropBox.height > height
    ) {
      throw new Error('Crop area is outside page boundaries');
    }

    page.setCropBox(cropBox.x, cropBox.y, cropBox.width, cropBox.height);

    // Save the cropped PDF as a Blob
    const croppedPdfBytes = await pdfDoc.save();
    return new Blob([croppedPdfBytes], { type: 'application/pdf' });
  } catch (error) {
    console.error('Error cropping PDF:', error);
    throw new Error(`Failed to crop PDF: ${error.message}`);
  }
}