export interface BootstrapScriptPayload {
  filename: string;
  minVersion: string;
  script: string;
  notes: string[];
}

export function generateBootstrapScript(): BootstrapScriptPayload {
  const script = `# RForge (Router Forge) — Bootstrap REST API MikroTik RouterOS v7
# Tempel skrip ini 1x di Terminal WinBox atau SSH, lalu ganti PASSWORD_KUAT_ANDA.

# 1. Buat sertifikat SSL self-signed untuk layanan www-ssl (HTTPS port 443)
/certificate
add name=rforge-rest-ca common-name=rforge-rest-ca key-usage=key-cert-sign,crl-sign days-valid=3650
sign rforge-rest-ca
:delay 3s
add name=rforge-rest-srv common-name=rforge.local key-usage=digital-signature,key-encipherment,tls-server days-valid=3650
sign rforge-rest-srv ca=rforge-rest-ca
:delay 3s

# 2. Aktifkan REST API HTTPS (www-ssl) di port 443
/ip service
set www-ssl certificate=rforge-rest-srv port=443 disabled=no

# 3. Buat grup izin terbatas (tanpa hak ubah user, password, policy, atau reboot/reset)
# Catatan: policy "rest-api" tersedia di RouterOS v7.10+.
# Untuk RouterOS v7.1–v7.9, ganti "rest-api" menjadi "api,web".
/user group
add name=rforge-agent policy=read,write,rest-api,test,!local,!telnet,!ssh,!ftp,!reboot,!policy,!winbox,!password,!web,!api,!sniff,!sensitive,!romon

# 4. Buat akun khusus agen RForge
/user
add name=agent-svc group=rforge-agent password="PASSWORD_KUAT_ANDA" comment="Akun REST API khusus RForge"
`;

  return {
    filename: "rforge-bootstrap-v7.rsc",
    minVersion: "RouterOS v7.10+ (v7.1–v7.9 lihat catatan policy)",
    script,
    notes: [
      "Ganti PASSWORD_KUAT_ANDA dengan password acak sebelum menjalankan skrip.",
      "Jeda :delay 3s disiapkan agar proses signing RSA pada perangkat hAP fisik selesai sebelum sertifikat dipakai www-ssl.",
      "Grup rforge-agent hanya diberi izin read, write, rest-api, dan test — tidak memiliki hak menghapus user admin, membuka WinBox/SSH, atau mereset router.",
      "Di versi web publik, pendaftaran profil router dilakukan di konfigurasi server (.env) untuk mencegah SSRF.",
    ],
  };
}
