import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "../src/index.mjs";
import { handleStorage, JEE_PAPERS_ZIP_PATH, LEGACY_JEE_PAPERS_ZIP_PATH, UCEED_PAPERS_ZIP_PATH } from "../src/storage.mjs";
import { authSecurityInternals, verifyStudyBundleProof } from "../src/auth.mjs";
import { S3Client } from "@aws-sdk/client-s3";

const request = (body, name = "jee-paper-bundle") => new Request(`https://api.example/v1/functions/${name}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

test("ZIP rejects missing, forged and mismatched OTP proofs", async () => {
  const proof = authSecurityInternals.issueLeadOtpProof("+919876543210");
  for (const name of ["jee-paper-bundle", "uceed-paper-bundle"]) {
    for (const body of [{ phone: "9876543210" }, { phone: "9876543210", otp_verification_token: "forged" }, { phone: "9876543211", otp_verification_token: proof }]) {
      assert.equal((await handleRequest(request(body, name))).status, 403);
    }
  }
});

test("ZIP verification issues a five-minute signed S3 download without querying the database", async t => {
  const keys = { AWS_S3_BUCKET: "test-media-bucket", MEDIA_BASE_URL: "https://api.example/storage/v1/object/public", AWS_ACCESS_KEY_ID: "test-access-key", AWS_SECRET_ACCESS_KEY: "test-secret-key" };
  for (const [key, value] of Object.entries(keys)) {
    const previous = process.env[key]; process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  const proof = authSecurityInternals.issueLeadOtpProof("+919876543210");
  for (const [name, bucket, path] of [["jee-paper-bundle", "study-material", JEE_PAPERS_ZIP_PATH], ["uceed-paper-bundle", "private-study-material", UCEED_PAPERS_ZIP_PATH]]) {
    const response = await handleRequest(request({ phone: "9876543210", otp_verification_token: proof }, name));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    const url = new URL((await response.json()).download_url);
    assert.ok(url.pathname.endsWith(`${bucket}/${path}`));
    assert.equal(url.searchParams.get("X-Amz-Expires"), "300");
    assert.ok(url.searchParams.get("X-Amz-Signature"));
  }
});

test("both public ZIP URLs reject downloads without OTP", async () => {
  for (const path of [JEE_PAPERS_ZIP_PATH, LEGACY_JEE_PAPERS_ZIP_PATH, UCEED_PAPERS_ZIP_PATH, "class-12/cbse/physics/all-papers.zip"]) {
    await assert.rejects(handleStorage(new Request(`https://api.example/storage/v1/object/public/study-material/${path}`)), e => e.status === 403 && e.code === "OTP_REQUIRED");
  }
  await assert.rejects(handleStorage(new Request(`https://api.example/storage/v1/object/public/private-study-material/${UCEED_PAPERS_ZIP_PATH}`)), e => e.status === 403 && e.code === "STORAGE_BUCKET_PRIVATE");
});

test("study bundle proof lasts a year and is bound to the verified phone", () => {
  const token = authSecurityInternals.issueLeadOtpProof("+919876543210", "study_bundle");
  const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  assert.equal(payload.exp - payload.iat, 365 * 24 * 60 * 60);
  assert.equal(verifyStudyBundleProof(token, "+919876543210"), true);
  assert.equal(verifyStudyBundleProof(token, "+919876543211"), false);
  assert.equal(verifyStudyBundleProof(authSecurityInternals.issueLeadOtpProof("+919876543210"), "+919876543210"), false);
});

test("individual JEE and UCEED papers download as attachments without OTP", async t => {
  for (const [key, value] of Object.entries({ AWS_S3_BUCKET: "test-media-bucket", MEDIA_BASE_URL: "https://api.example/storage/v1/object/public" })) {
    const previous = process.env[key]; process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  const send = S3Client.prototype.send;
  S3Client.prototype.send = async () => ({ ContentType: "application/pdf", ContentLength: 4, Body: { transformToWebStream: () => new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([37, 80, 68, 70])); controller.close(); } }) } });
  t.after(() => { S3Client.prototype.send = send; });
  for (const path of ["jee-main/2017-2021/older.pdf", "jee-main/2022-2026/newer.pdf", "uceed/2015-2026/DekhoCampus_UCEED_2026_Paper_and_Answer_Key.pdf"]) {
    const url = `https://api.example/storage/v1/object/public/study-material/${path}`;
    for (const method of ["GET", "HEAD"]) {
      const response = await handleStorage(new Request(url, { method }));
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-disposition"), "attachment");
    }
  }
});
