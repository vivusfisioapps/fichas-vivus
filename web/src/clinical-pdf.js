import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb } from "pdf-lib";
import { normalizeEvaluationContent } from "./evaluation-content.js";
import { normalizeSessionContent } from "./session-content.js";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 48;
const INK = rgb(0.074, 0.149, 0.125);
const MUTED = rgb(0.290, 0.369, 0.341);
const ACCENT = rgb(0.059, 0.463, 0.431);
const HAIRLINE = rgb(0.831, 0.878, 0.851);

function displayDate(value) {
  const [day, time = ""] = String(value || "").split("T");
  const [year, month, date] = day.split("-");
  return year && month && date ? `${date}/${month}/${year}${time ? ` · ${time}` : ""}` : "Data por confirmar";
}

function pdfText(value) {
  return String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim() || "Por preencher";
}

function wrapLine(text, font, size, maxWidth) {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) { lines.push(line); line = ""; }
    for (const character of word) {
      const next = line + character;
      if (line && font.widthOfTextAtSize(next, size) > maxWidth) {
        lines.push(line);
        line = character;
      } else line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function generateClinicalPdf({ form, content, regularFont, boldFont, logo }) {
  if (!form || !content || !regularFont || !boldFont) throw new Error("Dados do PDF em falta");
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(regularFont, { subset: true });
  const bold = await pdf.embedFont(boldFont, { subset: true });
  let image = null;
  if (logo) image = await pdf.embedPng(logo);
  const kind = form.type === "avaliacao" ? "Ficha de Avaliação" : "Plano de Sessão";
  const fields = form.type === "avaliacao"
    ? normalizeEvaluationContent(content) : normalizeSessionContent(content);
  pdf.setTitle(kind);
  pdf.setAuthor("VivusFisio");
  pdf.setSubject("Ficha clínica preparada");
  let page;
  let y;
  const addPage = () => {
    page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    y = PAGE_HEIGHT - MARGIN;
  };
  const space = (height) => {
    if (y - height < MARGIN + 24) addPage();
  };
  const text = (value, x, size, font, color = INK) => {
    page.drawText(pdfText(value), { x, y, size, font, color });
  };
  const section = (title) => {
    space(50);
    y -= 18;
    text(title, MARGIN, 13, bold);
    y -= 9;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_WIDTH - MARGIN, y },
      thickness: 0.8, color: HAIRLINE });
    y -= 21;
  };
  const field = (label, value) => {
    space(38);
    text(label, MARGIN, 10, bold, MUTED);
    y -= 17;
    for (const paragraph of pdfText(value).split(/\r?\n/)) {
      const lines = wrapLine(paragraph, regular, 10.5, PAGE_WIDTH - MARGIN * 2);
      for (const line of lines) {
        space(16);
        if (line) page.drawText(line, { x: MARGIN, y, size: 10.5, font: regular, color: INK });
        y -= 16;
      }
    }
    y -= 12;
  };

  addPage();
  if (image) {
    const ratio = image.width / image.height;
    page.drawImage(image, { x: MARGIN, y: y - 36, width: 36 * ratio, height: 36 });
  }
  const brandX = MARGIN + (image ? 48 : 0);
  text("VivusFisio", brandX, 19, bold);
  y -= 35;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_WIDTH - MARGIN, y },
    thickness: 1, color: HAIRLINE });
  y -= 33;
  text(kind, MARGIN, 20, bold);
  y -= 25;
  text("Fechada · preparada para a visita", MARGIN, 10, bold, ACCENT);
  y -= 28;
  field("Pessoa", form.patientName || "Pessoa sem nome");
  field("Data da marcação", displayDate(form.startsAtLocal));
  field("Serviço", form.service || "Serviço por confirmar");
  field("Fisioterapeuta", form.therapistName || "Fisioterapeuta por associar");
  section(kind === "avaliacao" ? "Dados gerais" : "Registo da sessão");
  if (form.type === "avaliacao") {
    field("Data de nascimento", fields.birthDate || "");
    field("Profissão", fields.profession || "");
    section("Situação clínica");
    field("Sintomas", fields.symptoms || "");
    field("Situação atual", fields.situation || "");
    field("Historial médico", fields.history || "");
    section("Avaliação física");
    field("Avaliação postural", fields.posture || "");
    fields.testGroups.forEach((group, index) => {
      field(`Teste ${index + 1}`, group.test);
      field(`Observação do teste ${index + 1}`, group.observation);
    });
    section("Intervenção");
    fields.exerciseGroups.forEach((group, index) => {
      field(`Exercício ${index + 1}`, group.exercise);
      field(`Observação do exercício ${index + 1}`, group.observation);
    });
    field("Palpação", fields.palpation || "");
  } else {
    field("TPC", fields.homework || "");
    field("Sintomas da última semana", fields.symptoms || "");
    section("Exercícios e técnicas");
    fields.exerciseGroups.forEach((group, index) => {
      field(`Exercício ou técnica ${index + 1}`, group.exercise);
      field(`Observação ${index + 1}`, group.observation);
    });
  }
  const pages = pdf.getPages();
  pages.forEach((current, index) => {
    current.drawLine({ start: { x: MARGIN, y: MARGIN + 15 },
      end: { x: PAGE_WIDTH - MARGIN, y: MARGIN + 15 }, thickness: 0.8, color: HAIRLINE });
    current.drawText(`VivusFisio · ${index + 1}/${pages.length}`, {
      x: MARGIN, y: MARGIN, size: 8, font: regular, color: MUTED
    });
  });
  return pdf.save();
}
