import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkAscSecrets, SECRET_NAMES } from '../scripts/check-asc-secrets.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(root + p, 'utf8');

// A made-up key with the right shape. Not a real key.
const FAKE_BODY = 'MIGTAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBHkwdwIBAQQg' + 'A'.repeat(140);
const FAKE_P8 = `-----BEGIN PRIVATE KEY-----\n${FAKE_BODY.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----`;
const GOOD = {
    ASC_KEY_ID: 'AB12CD34EF',
    ASC_ISSUER_ID: '69a6de7e-1234-47e3-e053-5b8c7c11a4d1',
    ASC_API_KEY_P8: FAKE_P8,
    APPLE_TEAM_ID: 'Z9Y8X7W6V5',
};

describe('round 84: TestFlight secret check', () => {
    it('passes four well-formed secrets, CRLF and a trailing newline on the key included', () => {
        expect(checkAscSecrets(GOOD)).toEqual([]);
        expect(checkAscSecrets({ ...GOOD, ASC_API_KEY_P8: FAKE_P8.replace(/\n/g, '\r\n') + '\n' })).toEqual([]);
    });

    it('names every missing secret in one line', () => {
        const p = checkAscSecrets({ ASC_KEY_ID: GOOD.ASC_KEY_ID, APPLE_TEAM_ID: '  ' });
        expect(p).toHaveLength(1);
        expect(p[0]).toContain('ASC_ISSUER_ID, ASC_API_KEY_P8, APPLE_TEAM_ID');
        expect(checkAscSecrets({})[0]).toContain(SECRET_NAMES.join(', '));
    });

    it('catches a space or line break around an id', () => {
        for (const name of ['ASC_KEY_ID', 'APPLE_TEAM_ID', 'ASC_ISSUER_ID']) {
            const p = checkAscSecrets({ ...GOOD, [name]: GOOD[name] + '\n' });
            expect(p).toHaveLength(1);
            expect(p[0]).toMatch(new RegExp(`^${name} has a space or line break`));
        }
    });

    it('catches the Issuer ID pasted as the Key ID or Team ID', () => {
        const p = checkAscSecrets({ ...GOOD, ASC_KEY_ID: GOOD.ASC_ISSUER_ID });
        expect(p.join(' ')).toContain('ASC_KEY_ID looks like the Issuer ID');
    });

    it('catches a wrong-length id and a malformed issuer', () => {
        expect(checkAscSecrets({ ...GOOD, APPLE_TEAM_ID: 'ABC123' })[0]).toMatch(/^APPLE_TEAM_ID should be/);
        expect(checkAscSecrets({ ...GOOD, ASC_ISSUER_ID: 'not-a-uuid' })[0]).toMatch(/^ASC_ISSUER_ID should be/);
    });

    it('catches the same id pasted twice', () => {
        const p = checkAscSecrets({ ...GOOD, APPLE_TEAM_ID: GOOD.ASC_KEY_ID });
        expect(p.join(' ')).toContain('are the same');
    });

    it('catches a key without its BEGIN line, cut short, or with a broken body', () => {
        const noBegin = FAKE_P8.split('\n').slice(1).join('\n');
        const cut = FAKE_P8.split('\n').slice(0, 2).join('\n');
        const broken = FAKE_P8.replace(FAKE_BODY.slice(0, 64), 'not base64 at all!!');
        expect(checkAscSecrets({ ...GOOD, ASC_API_KEY_P8: noBegin })[0]).toMatch(/should start with/);
        expect(checkAscSecrets({ ...GOOD, ASC_API_KEY_P8: cut })[0]).toMatch(/should end with/);
        expect(checkAscSecrets({ ...GOOD, ASC_API_KEY_P8: broken })[0]).toMatch(/looks incomplete/);
    });

    it('never puts a secret value in a message', () => {
        const bad = { ASC_KEY_ID: 'SECRETKEY99X', ASC_ISSUER_ID: 'issuer-secret', ASC_API_KEY_P8: 'secretp8body', APPLE_TEAM_ID: 'SECRETKEY99X' };
        const text = checkAscSecrets(bad).join(' ');
        for (const v of Object.values(bad)) expect(text).not.toContain(v);
    });

    it('as a command, exits 1 with ::error:: lines and 0 when all is well, printing no values', () => {
        const script = root + 'scripts/check-asc-secrets.mjs';
        const base = { PATH: process.env.PATH };
        let out = '';
        let code = 0;
        try {
            execFileSync(process.execPath, [script], { env: { ...base, ASC_KEY_ID: 'SHORT' }, encoding: 'utf8' });
        } catch (e) {
            code = e.status;
            out = e.stdout;
        }
        expect(code).toBe(1);
        expect(out).toMatch(/^::error::Missing repository secrets/m);
        expect(out).not.toContain('SHORT');
        const ok = execFileSync(process.execPath, [script], { env: { ...base, ...GOOD }, encoding: 'utf8' });
        expect(ok).toContain('look right');
        expect(ok).not.toContain(GOOD.ASC_KEY_ID);
    });

    it('the workflow runs the check after checkout and before npm ci, and the checklist explains it', () => {
        const yml = read('.github/workflows/ios-testflight.yml');
        const order = ['uses: actions/checkout', 'node scripts/check-asc-secrets.mjs', 'run: npm ci', 'xcodebuild archive'].map((s) => yml.indexOf(s));
        expect(order.every((i) => i > 0)).toBe(true);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
        const release = read('store/RELEASE.md');
        expect(release).toContain('Check secrets step');
        expect(release).toContain('Your next steps are 2 to 5, then 9');
    });

    it('has no em dashes', () => {
        for (const p of ['scripts/check-asc-secrets.mjs', '.github/workflows/ios-testflight.yml', 'store/RELEASE.md']) {
            expect(read(p)).not.toContain('\u2014');
        }
    });
});
