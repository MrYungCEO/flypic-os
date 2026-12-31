import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getBootstrapAdminEmails,
  isBootstrapAdminEmail,
  getDefaultAlertEmail,
} from '../admin-email';

function withEnv<T>(patch: Record<string, string | undefined>, fn: () => T): T {
  const keys = ['ADMIN_EMAILS', 'ADMIN_EMAIL', 'OWNER_EMAIL', 'ALERT_EMAIL_TO'];
  const saved: Record<string, string | undefined> = {};
  for (const key of keys) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return fn();
  } finally {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

test('getBootstrapAdminEmails returns empty set and fails closed when unset', () => {
  withEnv({}, () => {
    const set = getBootstrapAdminEmails();
    assert.equal(set.size, 0);
    assert.equal(isBootstrapAdminEmail('admin@flypic.ai'), false);
    assert.equal(isBootstrapAdminEmail('owner@example.com'), false);
    assert.equal(isBootstrapAdminEmail(''), false);
    assert.equal(isBootstrapAdminEmail(null), false);
    assert.equal(isBootstrapAdminEmail(undefined), false);
  });
});

test('getBootstrapAdminEmails parses comma-separated ADMIN_EMAILS, ADMIN_EMAIL, and OWNER_EMAIL normalized', () => {
  withEnv(
    {
      ADMIN_EMAILS: ' Alice@Example.com , , bob@example.com ',
      ADMIN_EMAIL: '  Ops@FlyPic.ai  ',
      OWNER_EMAIL: 'FOUNDER@FLYPIC.AI',
    },
    () => {
      const set = getBootstrapAdminEmails();
      assert.deepEqual(
        [...set].sort(),
        ['alice@example.com', 'bob@example.com', 'founder@flypic.ai', 'ops@flypic.ai']
      );
      assert.equal(isBootstrapAdminEmail('ALICE@example.com'), true);
      assert.equal(isBootstrapAdminEmail('  bob@example.com  '), true);
      assert.equal(isBootstrapAdminEmail('ops@flypic.ai'), true);
      assert.equal(isBootstrapAdminEmail('founder@flypic.ai'), true);
      assert.equal(isBootstrapAdminEmail('intruder@example.com'), false);
    }
  );
});

test('isBootstrapAdminEmail fails closed on whitespace-only env vars and nullish inputs', () => {
  withEnv({ ADMIN_EMAILS: ' , ,  ', ADMIN_EMAIL: '   ', OWNER_EMAIL: '' }, () => {
    assert.equal(getBootstrapAdminEmails().size, 0);
    assert.equal(isBootstrapAdminEmail('anyone@example.com'), false);
    assert.equal(isBootstrapAdminEmail('   '), false);
    assert.equal(isBootstrapAdminEmail(null), false);
    assert.equal(isBootstrapAdminEmail(undefined), false);
  });
});

test('getDefaultAlertEmail prefers ALERT_EMAIL_TO, falls back to ADMIN_EMAIL, else empty string', () => {
  withEnv({}, () => {
    assert.equal(getDefaultAlertEmail(), '');
  });

  withEnv({ ADMIN_EMAIL: '  admin@flypic.ai  ' }, () => {
    assert.equal(getDefaultAlertEmail(), 'admin@flypic.ai');
  });

  withEnv(
    {
      ALERT_EMAIL_TO: '  alerts@flypic.ai  ',
      ADMIN_EMAIL: 'admin@flypic.ai',
    },
    () => {
      assert.equal(getDefaultAlertEmail(), 'alerts@flypic.ai');
    }
  );

  withEnv(
    {
      ALERT_EMAIL_TO: '   ',
      ADMIN_EMAIL: 'fallback@flypic.ai',
    },
    () => {
      assert.equal(getDefaultAlertEmail(), 'fallback@flypic.ai');
    }
  );
});
