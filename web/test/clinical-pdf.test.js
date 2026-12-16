import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { generateClinicalPdf } from "../src/clinical-pdf.js";

const fontPath = new URL("../node_modules/@fontsource/noto-sans/files/", import.meta.url);
const fonts = Promise.all([
  readFile(new URL("noto-sans-latin-400-normal.woff", fontPath)),
  readFile(new URL("noto-sans-latin-700-normal.woff", fontPath))
]);

test("prepares a multi-page evaluation PDF with accented clinical text", async () => {
  const [regularFont, boldFont] = await fonts;
  const logo = await readFile(new URL("../src/assets/logo-vivus.png", import.meta.url));
  const bytes = await generateClinicalPdf({
    form: { type: "avaliacao", patientName: "Inês da Conceição", therapistName: "Ana Pereira",
      service: "Avaliação", startsAtLocal: "2026-12-17T10:30" },
    content: { symptoms: "Dor pélvica e alteração da posição. ".repeat(160),
      testGroups: [{ test: "Equilíbrio", observation: "Sem reação" },
        { test: "Mobilidade", observation: "Recuperação gradual" }],
      exerciseGroups: [{ exercise: "Respiração", observation: "Tolerância boa" }] },
    regularFont, boldFont, logo
  });
  assert.equal(Buffer.from(bytes).subarray(0, 5).toString(), "%PDF-");
  const pdf = await PDFDocument.load(bytes);
  assert.ok(pdf.getPageCount() >= 2);
  assert.equal(pdf.getTitle(), "Ficha de Avaliação");
});

test("prepares a session PDF with separate exercise observations", async () => {
  const [regularFont, boldFont] = await fonts;
  const bytes = await generateClinicalPdf({
    form: { type: "sessao", patientName: "Pessoa de Teste", therapistName: "Ana Pereira",
      startsAtLocal: "2026-12-17T11:00" },
    content: { homework: "Concluído", exerciseGroups: [
      { exercise: "Ponte", observation: "Sem dor" },
      { exercise: "Marcha", observation: "Melhor controlo" }
    ] }, regularFont, boldFont
  });
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 1);
  assert.equal(pdf.getTitle(), "Plano de Sessão");
});
