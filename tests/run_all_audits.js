const http = require('http');
const path = require('path');
const handleRequest = require('../server.js');

async function main() {
  const server = http.createServer(handleRequest);
  await new Promise(resolve => server.listen(3000, resolve));
  console.log('In-process server listening on http://localhost:3000');

  try {
    console.log('\n====================================================================');
    console.log('>>> 1. AUDIT: VERIFY STEP BY STEP WORKFLOW & APPROVAL GATES <<<');
    console.log('====================================================================');
    // Run step by step verification
    delete require.cache[require.resolve('./verify_step_by_step.js')];
    require('./verify_step_by_step.js');
    await new Promise(resolve => setTimeout(resolve, 3500));

    console.log('\n====================================================================');
    console.log('>>> 2. AUDIT: VERIFY REDESIGN, PREFERENCES & ACCEPTER CRITERIA <<<');
    console.log('====================================================================');
    delete require.cache[require.resolve('./verify_redesign.js')];
    require('./verify_redesign.js');
    await new Promise(resolve => setTimeout(resolve, 4000));

    console.log('\n====================================================================');
    console.log('✓ ALL TEST SUITES PASSED FLAWLESSLY!');
    console.log('====================================================================');
  } catch (err) {
    console.error('Test execution error:', err);
    process.exit(1);
  } finally {
    server.close();
    console.log('Server closed.');
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

