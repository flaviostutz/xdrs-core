// Fails when the worked example in _core-adr-policy-021 differs from the tested fixture files.
const fs = require('fs');
const path = require('path');

const policy = fs.readFileSync(path.join(__dirname, '../../.xdrs/_core/adrs/principles/021-skill-bundling.md'), 'utf8');
const blocks = [...policy.matchAll(/```makefile\n([\s\S]*?)```/g)].map((m) => m[1]);
const expected = [
  ['skill Makefile', 'skills/fixture-parent/Makefile'],
  ['bundle.mk', 'skills/fixture-leaf/bundle.mk'],
];

let failed = false;
expected.forEach(([label, file], i) => {
  const actual = fs.readFileSync(path.join(__dirname, file), 'utf8');
  if (blocks[i] !== actual) {
    console.error(`policy 021 worked example (${label}) differs from examples/skill-bundling/${file}`);
    failed = true;
  }
});
if (failed) process.exit(1);
console.log('policy 021 worked example matches the fixtures');
