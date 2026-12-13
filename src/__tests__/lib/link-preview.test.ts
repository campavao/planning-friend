import { isFetchablePublicUrl, previewFromUrl } from "@/lib/link-preview";

describe("isFetchablePublicUrl", () => {
  it("allows ordinary public sites", () => {
    expect(isFetchablePublicUrl("https://www.christkindlmarket.com/")).toBe(true);
    expect(isFetchablePublicUrl("http://example.com/a?b=c")).toBe(true);
  });

  it("refuses local, private and odd addresses", () => {
    for (const url of [
      "http://localhost:3000",
      "http://127.0.0.1/",
      "http://10.1.2.3/",
      "http://172.16.0.1/",
      "http://192.168.1.1/",
      "http://169.254.169.254/latest/meta-data",
      "http://[::1]/",
      "http://intranet/",
      "http://db.internal/",
      "ftp://example.com/",
      "https://user:pass@example.com/",
      "not a url",
    ]) {
      expect(isFetchablePublicUrl(url)).toBe(false);
    }
  });
});

describe("previewFromUrl", () => {
  it("names a TikTok by its creator", () => {
    expect(
      previewFromUrl("https://www.tiktok.com/@zachking/video/676850482333")
    ).toMatchObject({ title: "TikTok from @zachking", siteName: "TikTok" });
  });

  it("says what kind of Instagram link it is", () => {
    expect(previewFromUrl("https://www.instagram.com/reel/abc/").title).toBe(
      "Instagram reel"
    );
    expect(previewFromUrl("https://www.instagram.com/p/abc/").title).toBe(
      "Instagram post"
    );
  });

  it("reads the place and address out of a resolved Google Maps pin", () => {
    expect(
      previewFromUrl(
        "https://www.google.com/maps?q=Roost+Chicken+%26+Biscuits,+494+N+Milwaukee+Ave,+Chicago,+IL+60654&ftid=1"
      )
    ).toMatchObject({
      title: "Roost Chicken & Biscuits",
      description: "494 N Milwaukee Ave, Chicago, IL 60654",
      siteName: "Google Maps",
    });
  });

  it("falls back to the bare domain", () => {
    expect(previewFromUrl("https://www.example.com/x").title).toBe(
      "example.com"
    );
  });
});
