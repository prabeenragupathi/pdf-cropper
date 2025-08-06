import express from "express";
import cors from "cors";
import { PORT } from "#config/env.js";
import { errorHandler } from "#utils/error.js";
import fs from "fs/promises";
import {PDFDocument} from "pdf-lib";
import multer from "multer";

const upload = multer({ dest: "uploads/" });



const app = express();

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
  res.send("Hello from Quick Express Gen!");
});

// Ensure uploads directory exists
const init = async () => {
  try {
    await fs.mkdir("uploads", { recursive: true });
  } catch (error) {
    console.error("Error creating uploads directory:", error);
  }
};
init();

// Crop PDF endpoint
app.post('/crop', upload.single('pdf'), async (req, res) => {
  try {
    const { path: filePath } = req.file;
    const { crop, pageNumber } = req.body;
    const cropData = JSON.parse(crop);
    const pageNum = parseInt(pageNumber, 10);

    // Read PDF file
    const pdfBytes = await fs.readFile(filePath);
    const srcDoc = await PDFDocument.load(pdfBytes);

    // Validate page number
    if (pageNum < 1 || pageNum > srcDoc.getPageCount()) {
      throw new Error(`Invalid page number: ${pageNum}. PDF has ${srcDoc.getPageCount()} pages.`);
    }

    // Create new PDF with only the selected page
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

    // Save cropped PDF
    const croppedPdfBytes = await pdfDoc.save();
    await fs.unlink(filePath); // Clean up uploaded file

    // Send cropped PDF
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename=cropped_page_${pageNum}.pdf`,
    });
    res.send(Buffer.from(croppedPdfBytes));
  } catch (error) {
    console.error('Error processing PDF:', error);
    res.status(500).send(`Error cropping PDF: ${error.message}`);
  }
});

//! error handler middleware
app.use(errorHandler);

const startServer = () => {
  app.listen(PORT, () => {
    console.log(`🚀 Server running at http://localhost:${PORT}`);
  });
};

startServer();
