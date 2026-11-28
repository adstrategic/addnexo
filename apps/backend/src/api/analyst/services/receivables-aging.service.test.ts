import assert from "node:assert/strict";
import test from "node:test";

/**
 * Pure aging-bucket logic mirrored from the service for unit coverage without
 * a live database. Keep in sync with bucketForDays in the service file.
 */
const bucketForDays = (daysPastDue: number): string => {
  if (daysPastDue <= 0) return "current";
  if (daysPastDue <= 30) return "1_30";
  if (daysPastDue <= 60) return "31_60";
  if (daysPastDue <= 90) return "61_90";
  return "90_plus";
};

void test("aging buckets classify current and overdue ranges", () => {
  assert.equal(bucketForDays(-5), "current");
  assert.equal(bucketForDays(0), "current");
  assert.equal(bucketForDays(1), "1_30");
  assert.equal(bucketForDays(30), "1_30");
  assert.equal(bucketForDays(31), "31_60");
  assert.equal(bucketForDays(60), "31_60");
  assert.equal(bucketForDays(61), "61_90");
  assert.equal(bucketForDays(90), "61_90");
  assert.equal(bucketForDays(91), "90_plus");
  assert.equal(bucketForDays(200), "90_plus");
});
