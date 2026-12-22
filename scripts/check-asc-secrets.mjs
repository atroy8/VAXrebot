// Checks the four TestFlight secrets before the macOS build starts.
//
// Used by .github/workflows/ios-testflight.yml, step "Check secrets". A secret
// pasted with a missing line, a space at the end, or two ids swapped used to
// fail 10 minutes later inside xcodebuild with an unclear signing error. This
// catches those in a second and says which secret to fix.
//
// It never prints a secret's value, only its name and what is wrong.
//
// Run by hand: ASC_KEY_ID=... ASC_ISSUER_ID=... ASC_API_KEY_P8="$(cat key.p8)"
//   APPLE_TEAM_ID=... node scripts/check-asc-secrets.mjs

export const SECRET_NAMES = ['ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_API_KEY_P8', 'APPLE_TEAM_ID'];

const TEN_CHAR_ID = /^[A-Z0-9]{10}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const P8_BEGIN = '-----BEGIN PRIVATE KEY-----';
const P8_END = '-----END PRIVATE KEY-----';

/**
 * Returns a list of problems, one plain sentence each. Empty means all four
 * secrets look right. Pure: reads only the object it is given.
 * @param {Record<string, string | undefined>} env
 * @returns {string[]}
 */
export function checkAscSecrets(env) {
    const problems = [];
    const missing = SECRET_NAMES.filter((n) => !env[n] || !String(env[n]).trim());
    if (missing.length) {
        problems.push(`Missing repository secrets: ${missing.join(', ')}. See store/RELEASE.md, step 5.`);
    }

    const idRules = [
        ['ASC_KEY_ID', 'the Key ID from App Store Connect, Users and Access, Integrations (10 letters and digits)'],
        ['APPLE_TEAM_ID', 'the Team ID from developer.apple.com/account, Membership details (10 letters and digits)'],
    ];
    for (const [name, what] of idRules) {
        const raw = env[name];
        if (!raw || !raw.trim()) continue;
        if (raw !== raw.trim()) {
            problems.push(`${name} has a space or line break before or after it. Paste it again with nothing around it.`);
        } else if (UUID.test(raw)) {
            problems.push(`${name} looks like the Issuer ID (a long id with dashes). It should be ${what}.`);
        } else if (!TEN_CHAR_ID.test(raw)) {
            problems.push(`${name} should be ${what}; this one is ${raw.length} characters or has other symbols.`);
        }
    }

    const issuer = env.ASC_ISSUER_ID;
    if (issuer && issuer.trim()) {
        if (issuer !== issuer.trim()) {
            problems.push('ASC_ISSUER_ID has a space or line break before or after it. Paste it again with nothing around it.');
        } else if (!UUID.test(issuer)) {
            problems.push('ASC_ISSUER_ID should be the Issuer ID from the top of the App Store Connect API page, a long id with dashes (8-4-4-4-12).');
        }
    }

    const keyId = env.ASC_KEY_ID && env.ASC_KEY_ID.trim();
    const teamId = env.APPLE_TEAM_ID && env.APPLE_TEAM_ID.trim();
    if (keyId && teamId && keyId === teamId) {
        problems.push('ASC_KEY_ID and APPLE_TEAM_ID are the same. One of them was pasted twice: the Key ID is on the API key row, the Team ID is under Membership details.');
    }

    const p8 = env.ASC_API_KEY_P8;
    if (p8 && p8.trim()) {
        const text = p8.replace(/\r\n/g, '\n').trim();
        if (!text.startsWith(P8_BEGIN)) {
            problems.push(`ASC_API_KEY_P8 should start with the line ${P8_BEGIN}. Open the .p8 file in a text editor and paste all of it.`);
        } else if (!text.endsWith(P8_END)) {
            problems.push(`ASC_API_KEY_P8 should end with the line ${P8_END}. The paste looks cut short.`);
        } else {
            const body = text.slice(P8_BEGIN.length, text.length - P8_END.length).replace(/\s+/g, '');
            if (body.length < 100 || !/^[A-Za-z0-9+/]+={0,2}$/.test(body)) {
                problems.push('ASC_API_KEY_P8 has the BEGIN and END lines but the key between them looks incomplete. Paste the whole file again.');
            }
        }
    }
    return problems;
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
    const problems = checkAscSecrets(process.env);
    for (const p of problems) console.log(`::error::${p}`);
    if (problems.length) process.exit(1);
    console.log('All four TestFlight secrets look right.');
}
