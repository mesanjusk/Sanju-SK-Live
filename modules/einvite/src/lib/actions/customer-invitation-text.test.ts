// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";

const { authorize, update, revalidate, transaction, updateEvents } = vi.hoisted(() => ({
  authorize: vi.fn(), update: vi.fn(), revalidate: vi.fn(), transaction: vi.fn(), updateEvents: vi.fn(),
}));
vi.mock("@/lib/invitation-access", () => ({ authorizeInvitationAccess: authorize }));
vi.mock("@/lib/db", () => ({ db: { invitation: { update }, $transaction: transaction } }));
vi.mock("next/cache", () => ({ revalidatePath: revalidate }));
import { confirmCustomerInvitationDateAction, saveCustomerInvitationTextAction } from "./customer-invitation-text";
import { customerHeroCanBeStyled, customerInvitationTextSchema, patchCustomerNameStyles } from "@/lib/validations/customer-invitation-text";

const id = "0123456789abcdef01234567";
const revision = "2026-02-01T10:00:00.000Z";
const updatedAt = new Date(revision);
const newRevision = "2026-02-01T10:00:01.000Z";
const sections = [
  { id: "hero", type: "HERO", visible: true, locked: false, order: 1, elementStyles: {
    "HERO.primaryName": { x: 15, fontRole: "display", underline: true },
    "HERO.secondaryName": { align: "center", fontRole: "script" },
    "HERO.heroHeadline": { text: "Preserve this", color: "#335544" },
  } },
  { id: "venue", type: "VENUE", visible: false, locked: true, order: 2, sectionStyle: { height: 600 } },
];
const invitation = { id, slug: "unchanged-public-url", status: "PUBLISHED", isDemo: false, updatedAt, sectionConfig: sections };

beforeEach(() => {
  vi.resetAllMocks();
  authorize.mockResolvedValue(invitation);
  update.mockResolvedValue({ updatedAt: new Date(newRevision) });
});

test("customer patch rejects artwork, theme, geometry, CSS injection and other unexpected writes", async () => {
  for (const patch of [
    { text: { bridePhoto: "other.jpg" } },
    { themeId: "other", text: { brideName: "Allowed but injection rejects the whole patch" } },
    { nameStyle: { color: "#aaaaaa", x: 10 } },
    { nameStyle: { color: "red;background-image:url(secret)" } },
    { sectionConfig: [{ visible: false }] },
    { status: "PUBLISHED" },
  ]) {
    expect(customerInvitationTextSchema.safeParse({ revision, ...patch }).success).toBe(false);
    expect((await saveCustomerInvitationTextAction(id, { revision, ...patch })).success).toBe(false);
  }
  expect(authorize).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
});

test("requires existing owner/private link authorization, rejects protected records and stale edits", async () => {
  for (const row of [null, { ...invitation, isDemo: true }, { ...invitation, status: "ARCHIVED" },
    { ...invitation, updatedAt: new Date(newRevision) }]) {
    authorize.mockResolvedValue(row);
    expect((await saveCustomerInvitationTextAction(id, { revision, text: { brideName: "New" } })).success).toBe(false);
    expect(authorize).toHaveBeenLastCalledWith(id, "owner");
  }
  expect(update).not.toHaveBeenCalled();
});

test("saves only declared text and name styling with optimistic concurrency and the same public URL", async () => {
  const result = await saveCustomerInvitationTextAction(id, {
    revision, text: { brideName: " Asha ", customMessage: "Welcome" },
    nameStyle: { color: "#112233", emphasis: "bold-italic" },
  });
  expect(result).toEqual({ success: true, data: { revision: newRevision } });
  const expected = patchCustomerNameStyles(sections, { color: "#112233", emphasis: "bold-italic" });
  expect(update).toHaveBeenCalledExactlyOnceWith({
    where: { id, updatedAt, status: "PUBLISHED" },
    data: { brideName: "Asha", customMessage: "Welcome", sectionConfig: expected },
    select: { updatedAt: true },
  });
  expect(expected?.[1]).toBe(sections[1]);
  expect(expected?.[0]).toEqual({ ...sections[0], elementStyles: {
    "HERO.primaryName": { x: 15, fontRole: "display", underline: true, color: "#112233", bold: true, italic: true },
    "HERO.secondaryName": { align: "center", fontRole: "script", color: "#112233", bold: true, italic: true },
    "HERO.heroHeadline": { text: "Preserve this", color: "#335544" },
  } });
  expect(revalidate).toHaveBeenCalledWith("/invite/unchanged-public-url");
});

test("locked, hidden and ambiguous hero layout does not get changed", async () => {
  for (const layout of [[{ ...sections[0], locked: true }], [{ ...sections[0], visible: false }], [sections[0], sections[0]], []]) {
    expect(customerHeroCanBeStyled(layout)).toBe(false);
    authorize.mockResolvedValue({ ...invitation, sectionConfig: layout });
    expect((await saveCustomerInvitationTextAction(id, { revision, nameStyle: { color: "#000000" } })).success).toBe(false);
  }
  expect(update).not.toHaveBeenCalled();
});

test("draft setup requires real calendar dates and never changes already-published invitations", async () => {
  for (const patch of [{ date: "2027-02-30" }, { date: "2027-01-01", themeId: "other" }]) {
    expect((await confirmCustomerInvitationDateAction(id, { revision, ...patch })).success).toBe(false);
  }
  expect((await confirmCustomerInvitationDateAction(id, { revision, date: "2027-01-01" })).success).toBe(false);
  expect(transaction).not.toHaveBeenCalled();
});

test("draft date setup uses one transaction and only changes matching ceremony dates for that draft", async () => {
  const prevDate = new Date("2026-12-10T08:00:00.000Z");
  const nextDate = new Date("2027-01-05T00:00:00.000Z");
  authorize.mockResolvedValue({ ...invitation, status: "DRAFT", brideName: "A", groomName: "B", weddingDate: prevDate, customerEditorMode: "TEXT_ONLY" });
  transaction.mockImplementation(run => run({ invitation: { update }, event: { updateMany: updateEvents } }));
  expect((await confirmCustomerInvitationDateAction(id, { revision, date: "2027-01-05" })).success).toBe(true);
  expect(transaction).toHaveBeenCalledOnce();
  expect(update).toHaveBeenCalledExactlyOnceWith({
    where: { id, updatedAt, status: "DRAFT" }, data: { weddingDate: nextDate, customerEventDateConfirmedAt: expect.any(Date) },
  });
  expect(updateEvents).toHaveBeenCalledExactlyOnceWith({
    where: { invitationId: id, date: prevDate }, data: { date: nextDate },
  });
});
