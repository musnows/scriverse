import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRuntime, type Runtime } from "../../src/app.js";

describe("工作台资源压缩", () => {
  let runtime: Runtime;

  beforeAll(() => {
    runtime = createRuntime({
      databasePath: ":memory:",
      masterSecret: "ui-response-compression-test-secret",
      disableUserAuth: true,
      serveUi: true
    });
  });

  afterAll(() => runtime.close());

  it("压缩页面和大型静态资源，跳过微小响应", async () => {
    const page = await request(runtime.app)
      .get("/")
      .set("Accept-Encoding", "gzip")
      .expect(200);
    const application = await request(runtime.app)
      .get("/app.js?v=mobile-performance")
      .set("Accept-Encoding", "gzip")
      .expect(200);
    const styles = await request(runtime.app)
      .get("/styles.css?v=mobile-performance")
      .set("Accept-Encoding", "gzip")
      .expect(200);
    const vendor = await request(runtime.app)
      .get("/vendor/vditor/dist/index.min.js?v=3.11.2")
      .set("Accept-Encoding", "gzip")
      .expect(200);
    const health = await request(runtime.app)
      .get("/api/health")
      .set("Accept-Encoding", "gzip")
      .expect(200);

    expect(page.headers["content-encoding"]).toBe("gzip");
    expect(application.headers["content-encoding"]).toBe("gzip");
    expect(styles.headers["content-encoding"]).toBe("gzip");
    expect(vendor.headers["content-encoding"]).toBe("gzip");
    expect(application.headers.vary).toContain("Accept-Encoding");
    expect(health.headers["content-encoding"]).toBeUndefined();
    expect(health.body.data.status).toBe("ok");
  });

  it("目录和正文按客户端支持的编码压缩，保留原始 JSON 语义", async () => {
    const work = runtime.store.createWork({ title: "压缩测试" });
    const volume = runtime.store.createVolume(String(work.id), { title: "第一卷" });
    const chapter = runtime.store.createChapter(String(work.id), {
      volumeId: String(volume.id), title: "起航", content: "大海上的风。".repeat(500)
    });
    for (const path of [`/api/works/${work.id}`, `/api/chapters/${chapter.id}`]) {
      const plain = await request(runtime.app).get(path).set("Accept-Encoding", "identity").expect(200);
      const compressed = await request(runtime.app).get(path).set("Accept-Encoding", "gzip").expect(200);
      expect(plain.headers["content-encoding"]).toBeUndefined();
      expect(compressed.headers["content-encoding"]).toBe("gzip");
      expect(compressed.headers.vary).toContain("Accept-Encoding");
      expect(compressed.body).toEqual(plain.body);
    }
  });
});
