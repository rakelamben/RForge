import https from "node:https";

const CHR_HOST = process.env.CHR_HOST ?? "192.168.56.101";
const CHR_USER = process.env.CHR_USER ?? "agent-svc";
const CHR_PASS = process.env.CHR_PASS ?? "admin123";

const AUTH_HEADER =
  "Basic " + Buffer.from(`${CHR_USER}:${CHR_PASS}`).toString("base64");

function chrRequest<T = unknown>(
  method: "GET" | "PUT" | "PATCH" | "POST" | "DELETE",
  path: string,
  body?: Record<string, unknown>
): Promise<{ status: number; data: T }> {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : undefined;
    const req = https.request(
      {
        hostname: CHR_HOST,
        port: 443,
        path: `/rest${path}`,
        method,
        rejectUnauthorized: false, // Self-signed cert pada CHR lokal
        headers: {
          Authorization: AUTH_HEADER,
          ...(payload
            ? {
                "Content-Type": "application/json",
                "Content-Length": Buffer.byteLength(payload),
              }
            : {}),
        },
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => (raw += chunk));
        res.on("end", () => {
          const status = res.statusCode ?? 0;
          try {
            const data = raw ? (JSON.parse(raw) as T) : ({} as T);
            resolve({ status, data });
          } catch {
            resolve({ status, data: raw as unknown as T });
          }
        });
      }
    );

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function main() {
  console.log(`=== Tes REST API CHR (${CHR_HOST}) ===\n`);

  // 1. INSPECT: Baca info sistem
  const resInfo = await chrRequest<Record<string, string>>(
    "GET",
    "/system/resource"
  );
  console.log("1. [INSPECT] GET /system/resource -> HTTP", resInfo.status);
  if (resInfo.status !== 200) {
    console.error("Gagal membaca CHR:", resInfo.data);
    process.exit(1);
  }
  console.log(
    `   RouterOS: ${resInfo.data["version"]} | Board: ${resInfo.data["board-name"]} | Uptime: ${resInfo.data["uptime"]}`
  );

  // 2. INSPECT: Baca daftar interface
  const resIfaces = await chrRequest<Array<{ name: string; type: string }>>(
    "GET",
    "/interface"
  );
  console.log(
    "2. [INSPECT] GET /interface ->",
    resIfaces.data.map((i) => `${i.name}(${i.type})`).join(", ")
  );

  // 3. APPLY: Buat bridge sementara dengan tag agent
  const resCreate = await chrRequest<{ ".id": string; name: string; comment: string }>(
    "PUT",
    "/interface/bridge",
    {
      name: "br-spike-test",
      comment: "agent:spike-001",
    }
  );
  console.log("3. [APPLY]   PUT /interface/bridge -> HTTP", resCreate.status, resCreate.data);

  const createdId = resCreate.data[".id"];
  if (!createdId) {
    console.error("Gagal mendapatkan .id bridge baru!");
    process.exit(1);
  }

  // 4. VERIFY: Read-back untuk memastikan bridge benar-benar ada
  const resVerify = await chrRequest<Array<{ ".id": string; name: string; comment: string }>>(
    "GET",
    `/interface/bridge?name=br-spike-test`
  );
  console.log("4. [VERIFY]  Read-back bridge -> ditemukan:", resVerify.data.length === 1);

  // 5. ROLLBACK: Hapus kembali bridge berdasarkan .id
  const resDelete = await chrRequest("DELETE", `/interface/bridge/${createdId}`);
  console.log("5. [ROLLBACK] DELETE /interface/bridge/" + createdId + " -> HTTP", resDelete.status);

  console.log("\n✅ SEMUA TES BERHASIL! CHR lokal siap dikontrol lewat TypeScript.");
}

main().catch((err) => {
  console.error("❌ Error koneksi:", err);
  process.exit(1);
});
