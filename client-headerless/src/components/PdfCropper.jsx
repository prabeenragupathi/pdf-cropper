import React, { useState, useRef, useEffect } from "react";
import * as pdfjsLib from "pdfjs-dist";
import { cropPDF } from '../utils/pdfCropper';

// Set the worker source for pdfjs-dist
pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.mjs";

const PdfCropper = () => {
  const [pdfFile, setPdfFile] = useState(null);
  const [cropArea, setCropArea] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });
  const [pageNumber, setPageNumber] = useState(1); // Default to page 1
  const [totalPages, setTotalPages] = useState(1);
  const canvasRef = useRef(null);
  const pdfRef = useRef(null);
  const [scale, setScale] = useState(1);
  const renderTaskRef = useRef(null); // Track ongoing render task
  const debounceRef = useRef(null); // For debouncing cropArea updates
  const [error, setError] = useState("")

  // Load and render PDF
  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file || file.type !== "application/pdf") {
      alert("Please upload a valid PDF file");
      return;
    }

    try {
      const fileReader = new FileReader();
      fileReader.onload = async () => {
        const typedArray = new Uint8Array(fileReader.result);
        const pdf = await pdfjsLib.getDocument(typedArray).promise;
        pdfRef.current = pdf;
        setTotalPages(pdf.numPages);
        setPageNumber(1); // Default to first page
        setPdfFile(file);
        setCropArea(null); // Reset crop area on new file

        // Render selected page
        await renderPage(1);
      };
      fileReader.readAsArrayBuffer(file);
    } catch (error) {
      if (error.name === "RenderingCancelledException") {
        return;
      }
      console.error("Error loading PDF:", error);
      alert("Failed to load PDF");
    }
  };

  // Render specific page
  const renderPage = async (pageNum) => {
    try {
      const page = await pdfRef.current.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });
      const canvas = canvasRef.current;

      // Calculate scale to fit screen height while preserving actual width
      const windowHeight = window.innerHeight - 200; // Adjust for header/footer
      const windowWidth = window.innerWidth - 40; // Adjust for padding
      const pdfHeight = viewport.height;
      const pdfWidth = viewport.width;
      const scaleToFitHeight = windowHeight / pdfHeight;
      const scaleToFitWidth = windowWidth / pdfWidth;
      const finalScale = Math.min(scaleToFitHeight, scaleToFitWidth, 1); // Don't upscale

      setScale(finalScale);

      // Set canvas dimensions to actual PDF size scaled
      canvas.width = pdfWidth * finalScale;
      canvas.height = pdfHeight * finalScale;

      const scaledViewport = page.getViewport({ scale: finalScale });
      const context = canvas.getContext("2d");

      // Cancel any ongoing render task
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }

      // Start new render task
      renderTaskRef.current = page.render({
        canvasContext: context,
        viewport: scaledViewport,
      });
      await renderTaskRef.current.promise;
      renderTaskRef.current = null; // Clear task after completion
    } catch (error) {
      if (error.name === "RenderingCancelledException") {
        return;
      }
      console.error("Error rendering page:", error);
    }
  };

  // Handle page selection
  const handlePageChange = (e) => {
    const newPage = parseInt(e.target.value, 10);
    if (newPage >= 1 && newPage <= totalPages) {
      setPageNumber(newPage);
      setCropArea(null); // Reset crop area on page change
      renderPage(newPage);
    }
  };

  // Handle mouse down to start crop selection
  const handleMouseDown = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / scale; // Adjust for scale
    const y = (e.clientY - rect.top) / scale;
    setStartPos({ x, y });
    setIsDragging(true);
  };

  // Handle mouse move to update crop area with debouncing
  const handleMouseMove = (e) => {
    if (!isDragging) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const currentX = (e.clientX - rect.left) / scale;
    const currentY = (e.clientY - rect.top) / scale;

    // Debounce cropArea updates to reduce render frequency
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    debounceRef.current = setTimeout(() => {
      setCropArea({
        x: Math.min(startPos.x, currentX),
        y: Math.min(startPos.y, currentY),
        width: Math.abs(currentX - startPos.x),
        height: Math.abs(currentY - startPos.y),
      });
    }, 50); // 50ms debounce
  };

  // Handle mouse up to end crop selection
  const handleMouseUp = () => {
    setIsDragging(false);
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  };

  // Redraw canvas with crop rectangle
  useEffect(() => {
    if (!pdfRef.current || !canvasRef.current) return;

    const redraw = async () => {
      try {
        const page = await pdfRef.current.getPage(pageNumber);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        const context = canvas.getContext("2d");

        // Cancel any ongoing render task
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
        }

        // Start new render task
        renderTaskRef.current = page.render({
          canvasContext: context,
          viewport,
        });
        await renderTaskRef.current.promise;
        renderTaskRef.current = null; // Clear task after completion

        // Draw crop rectangle if exists
        if (cropArea) {
          context.strokeStyle = "red";
          context.lineWidth = 2;
          context.strokeRect(
            cropArea.x * scale,
            cropArea.y * scale,
            cropArea.width * scale,
            cropArea.height * scale
          );
        }
      } catch (error) {
        if (error.name === "RenderingCancelledException") {
          return;
        }
        console.error("Error redrawing PDF:", error);
      }
    };

    redraw();
  }, [cropArea, scale, pageNumber]);

  // Submit crop coordinates to server

  const handleCrop = async () => {
    if (!pdfFile || !cropArea) {
      setError("Please upload a PDF and select a crop area");
      return;
    }

    // Validate crop area
    if (cropArea.width <= 0 || cropArea.height <= 0) {
      setError("Crop area must have positive width and height");
      return;
    }

    try {
      const croppedPdfBlob = await cropPDF(pdfFile, pageNumber, cropArea);

      // Create a downloadable link for the cropped PDF
      const url = URL.createObjectURL(croppedPdfBlob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `cropped_page_${pageNumber}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setError(null);
    } catch (error) {
      console.error("Error cropping PDF:", error);
      setError(`Failed to crop PDF: ${error.message}`);
    }
  };

  return (
    <div className="p-4 max-w-full mx-auto">
      <h1 className="text-2xl font-bold mb-4">PDF Cropper</h1>
      <div className="flex items-center mb-4">
        <input
          type="file"
          accept="application/pdf"
          onChange={handleFileChange}
          className="p-2 border rounded mr-4"
        />
        {totalPages > 1 && (
          <select
            value={pageNumber}
            onChange={handlePageChange}
            className="p-2 border rounded"
          >
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
              <option key={page} value={page}>
                Page {page}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="w-full overflow-auto">
        <canvas
          ref={canvasRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          className="border shadow-lg mb-4 mx-auto"
        />
      </div>
      <button
        onClick={handleCrop}
        className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600"
      >
        Crop PDF
      </button>
    </div>
  );
};

export default PdfCropper;
