import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import express from "express";
import sharp from "sharp";
import {
  maxPhotoBytes,
  originalProducts,
  originalPhotoId,
  photoTypes,
} from "../src/productPhotos.js";

const insert = `INSERT INTO product_photos (id, mime_type, data)
  VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING`;

export async function seedPhotos(db) {
  const { rows } = await db.query(
    "SELECT id FROM product_photos WHERE id = ANY($1::text[])",
    [originalProducts.map(originalPhotoId)],
  );
  for (const product of originalProducts) {
    const id = originalPhotoId(product);
    if (rows.some((row) => row.id === id)) continue;
    const data = await readFile(
      new URL(`../src/assets/products/${product}.webp`, import.meta.url),
    );
    await db.query(insert, [id, "image/webp", data]);
  }
}

export async function validatePhotos(db, state) {
  const products = state.catalog
    ? state.catalog.filter((x) => x.type === "Product")
    : state.menu || [];
  const ids = new Set();
  for (const product of products) {
    const id =
      product.photoId === undefined
        ? originalPhotoId(product.id)
        : product.photoId;
    if (typeof id !== "string" || !id || id.length > 64)
      throw new Error("Each product requires a photo.");
    ids.add(id);
  }
  if (!ids.size) return;
  const { rowCount } = await db.query(
    "SELECT id FROM product_photos WHERE id = ANY($1::text[])",
    [[...ids]],
  );
  if (rowCount !== ids.size)
    throw new Error("Product photo not found. Upload it again.");
}

export function photoRoutes(db) {
  const router = express.Router();
  router.get("/:id", async (req, res) => {
    const {
      rows: [photo],
    } = await db.query(
      "SELECT mime_type, data FROM product_photos WHERE id=$1",
      [req.params.id],
    );
    if (!photo) return res.status(404).json({ error: "Photo not found." });
    res
      .set({
        "Content-Type": photo.mime_type,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=31536000, immutable",
      })
      .send(photo.data);
  });

  router.post(
    "/",
    express.raw({ type: photoTypes, limit: maxPhotoBytes }),
    async (req, res) => {
      const data = req.body;
      if (!Buffer.isBuffer(data) || !data.length)
        return res
          .status(415)
          .json({ error: "Choose a JPEG, PNG or WebP photo." });
      const mime = req.is(photoTypes);
      try {
        const image = sharp(data, { limitInputPixels: 25_000_000 });
        const { format, pages } = await image.metadata();
        if (`image/${format}` !== mime || pages > 1)
          return res
            .status(415)
            .json({
              error: "Choose a still JPEG, PNG or WebP matching its file type.",
            });
        // Decode the pixels too, so a valid header cannot mask a corrupt photo.
        await image.resize(1, 1).raw().toBuffer();
      } catch {
        return res
          .status(400)
          .json({ error: "Choose a readable photo up to 25 megapixels." });
      }
      const id = createHash("sha256").update(data).digest("hex");
      await db.query(insert, [id, mime, data]);
      res.status(201).json({ id });
    },
  );
  return router;
}
