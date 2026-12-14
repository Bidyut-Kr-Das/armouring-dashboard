// Where a docket's Excel files live (lib/gtp/files.ts) and which enquiry-mail attachments AUTO GTP is offered (lib/gtp/enquiry-mails.ts).
import { describe, expect, it } from "vitest";
import { gtpFilePrefix, isExcelName, isGtpFilePath, parseGtpFilePath } from "../../lib/gtp/files.ts";
import { mailFiles } from "../../lib/gtp/enquiry-mails.ts";

describe("gtp files", () => {
  it("a store path belongs to one docket; a Drive link from the old app is not a store path", () => {
    expect(parseGtpFilePath(`${gtpFilePrefix("cmabc123")}GTP (2)-x7Yz.xlsx`)).toEqual({ recordId: "cmabc123" });
    expect(parseGtpFilePath("gtp/cmabc123/old.XLS")).toEqual({ recordId: "cmabc123" });
    for (const bad of ["https://drive.google.com/file/d/abcdefghijk/view", "factory/kgp/steel_bobbin/a.jpg", "gtp/cmabc123/a/b.xlsx", "gtp/../x.xlsx", "gtp/cmabc123/tender.pdf", "gtp/cmabc123/"]) expect(isGtpFilePath(bad), bad).toBe(false);
    expect(["a.xlsx", "b.XLS", "c.xlsm", "d.pdf", "xlsx"].map(isExcelName)).toEqual([true, true, false, false, false]);
  });
});

describe("enquiry mail files", () => {
  it("one file per attachment link with a Drive id, served by the Match Emails app", () => {
    const files = mailFiles([
      { thread_id: "t1", subject: "Enquiry one", attach_names: "Spec.pdf, BOQ.xlsx", attach_links: "https://drive.google.com/file/d/AAAAAAAAAAAA/view, https://drive.google.com/open?id=BBBBBBBBBBBB" },
      { thread_id: "t2", subject: null, attach_names: null, attach_links: "https://example.com/not-drive, https://drive.google.com/file/d/CCCCCCCCCCCC/view" },
      { thread_id: "t3", subject: "No files", attach_names: null, attach_links: null },
    ]);
    expect(files).toEqual([
      { name: "Spec.pdf", path: "/api/drive-file/AAAAAAAAAAAA", app: "EMAILS", thread_id: "t1", subject: "Enquiry one" },
      { name: "BOQ.xlsx", path: "/api/drive-file/BBBBBBBBBBBB", app: "EMAILS", thread_id: "t1", subject: "Enquiry one" },
      { name: "attachment-2", path: "/api/drive-file/CCCCCCCCCCCC", app: "EMAILS", thread_id: "t2", subject: null },
    ]);
  });
});
