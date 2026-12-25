/** Twice the size it is shown at, so that it stays sharp on paper. */
const ROOM = { width: 400, height: 120 };

/** A picture as a small JPEG on white, which every mail program and PDF can show. */
export const toLogo = async (file: File): Promise<string> => {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw new Error("This picture can't be read. Try a PNG or JPEG.");
    });
    // An SVG doesn't always say how large it is.
    const [width, height] = [image.naturalWidth || ROOM.width, image.naturalHeight || ROOM.height];
    const scale = Math.min(ROOM.width / width, ROOM.height / height, 1);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.92);
  } finally {
    URL.revokeObjectURL(url);
  }
};
