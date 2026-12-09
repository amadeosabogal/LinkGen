import QRCode from "qrcode";

/** QR como SVG en línea (nítido a cualquier tamaño). Lo genera la librería a partir de nuestra propia URL. */
export const qrSvg = (text) => QRCode.toString(text, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
/** QR como PNG de alta resolución (data URL) para descargar/imprimir. */
export const qrPngDataUrl = (text) => QRCode.toDataURL(text, { width: 1024, margin: 2, errorCorrectionLevel: "M" });
