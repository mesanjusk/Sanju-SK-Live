import { expect, it } from "vitest";
import { buildInvitationPdf } from "./build-invitation-pdf";
import { newPdfPage, newPdfPlaceholder } from "@/lib/validations/pdf-template";

it("renders absolute-positioned invitation text inside a full-size portrait PDF page", async () => {
  const pdf = await buildInvitationPdf([{
    ...newPdfPage(), size: "PORTRAIT",
    placeholders: [{ ...newPdfPlaceholder("STATIC"), staticText: "Nina and Sam" }],
  }], { brideName: "", groomName: "", coupleNames: "", weddingDateDisplay: "" });
  expect(pdf.toString("latin1")).toMatch(/\/MediaBox \[0 0 540 960\]/);
});
