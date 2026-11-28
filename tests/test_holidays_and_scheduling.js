// Test Academic Holidays & Dynamic Constraint Enforcement
const http = require('http');

function request(options, postData = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ status: res.statusCode, data: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });
    req.on('error', reject);
    if (postData) {
      req.write(typeof postData === 'string' ? postData : JSON.stringify(postData));
    }
    req.end();
  });
}

async function runTests() {
  console.log('=== RUNNING ACADEMIC HOLIDAYS & SCHEDULING INTEGRATION TESTS ===\n');

  // Test 1: GET /api/holidays
  console.log('[Test 1] Fetching Academic Holidays Registry...');
  const res1 = await request({
    hostname: 'localhost',
    port: 3000,
    path: '/api/holidays',
    method: 'GET'
  });

  if (res1.status !== 200 || !res1.data.holidays) {
    throw new Error(`Failed to fetch holidays: HTTP ${res1.status}`);
  }
  console.log(`✓ Fetched ${res1.data.holidays.length} holidays.`);
  const diwali = res1.data.holidays.find(h => h.name.includes('Diwali') || h.date === '2026-11-11');
  if (!diwali || diwali.block_classes !== true) {
    throw new Error('Default Diwali holiday missing or block_classes not enabled!');
  }
  console.log(`✓ Confirmed Diwali on ${diwali.date} (${diwali.day}) has block_classes: true.`);

  // Test 2: Add Custom Holiday on Tuesday 2026-11-10
  console.log('\n[Test 2] Declaring custom holiday on Tuesday (2026-11-10)...');
  const testHoliday = {
    id: 'HOL_TEST_ELECTION',
    date: '2026-11-10',
    day: 'Tuesday',
    name: 'State Election Holiday',
    type: 'Government Holiday',
    description: 'Mandatory civic holiday - polling stations active.',
    block_classes: true,
    active: true
  };

  const res2 = await request({
    hostname: 'localhost',
    port: 3000,
    path: '/api/holidays/save',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { holiday: testHoliday });

  if (res2.status !== 200) {
    throw new Error(`Failed to save test holiday: HTTP ${res2.status}`);
  }
  console.log(`✓ Saved custom holiday "${testHoliday.name}". Total holidays: ${res2.data.holidays.length}`);

  // Test 3: Generate Timetables across all sections and verify NO classes on declared holidays
  console.log('\n[Test 3] Generating multi-section timetable with holiday constraints active...');
  const res3 = await request({
    hostname: 'localhost',
    port: 3000,
    path: '/api/sections/generate-all',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, {});

  if (res3.status !== 200 || !res3.data.records) {
    throw new Error(`Failed to generate sections: HTTP ${res3.status}`);
  }

  const records = res3.data.records;
  console.log(`✓ Placed ${records.length} total classes across ${res3.data.total_sections} sections.`);

  const wednesdayClasses = records.filter(r => r.day === 'Wednesday' || r.date === '2026-11-11' || (r.iso_date && r.iso_date === '2026-11-11'));
  const tuesdayClasses = records.filter(r => r.day === 'Tuesday' || r.date === '2026-11-10' || (r.iso_date && r.iso_date === '2026-11-10'));

  console.log(`• Wednesday (Diwali) classes count: ${wednesdayClasses.length}`);
  console.log(`• Tuesday (Election Day) classes count: ${tuesdayClasses.length}`);

  if (wednesdayClasses.length > 0) {
    throw new Error(`FAIL: Found ${wednesdayClasses.length} classes scheduled on Wednesday (Diwali)! Holiday lock violated.`);
  }
  if (tuesdayClasses.length > 0) {
    throw new Error(`FAIL: Found ${tuesdayClasses.length} classes scheduled on Tuesday (Election Holiday)! Custom holiday lock violated.`);
  }
  console.log('✓ SUCCESS: Strict 0 classes scheduled on both Diwali and Election Day!');

  // Verify 0 collisions
  const val = res3.data.validation;
  console.log(`• Room collisions: ${val.room_collisions}`);
  console.log(`• Teacher collisions: ${val.teacher_collisions}`);
  console.log(`• Section collisions: ${val.section_collisions}`);

  if (val.room_collisions > 0 || val.teacher_collisions > 0 || val.section_collisions > 0) {
    throw new Error('FAIL: Cross-section collisions detected!');
  }
  console.log('✓ SUCCESS: 0 collisions verified mathematically across all resources.');

  // Test 4: Delete the test holiday
  console.log('\n[Test 4] Deleting test holiday (HOL_TEST_ELECTION)...');
  const res4 = await request({
    hostname: 'localhost',
    port: 3000,
    path: '/api/holidays/delete',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { id: 'HOL_TEST_ELECTION' });

  if (res4.status !== 200) {
    throw new Error(`Failed to delete holiday: HTTP ${res4.status}`);
  }
  console.log('✓ Successfully deleted test holiday.');

  // Test 5: Reset defaults
  console.log('\n[Test 5] Resetting holidays to official defaults...');
  const res5 = await request({
    hostname: 'localhost',
    port: 3000,
    path: '/api/holidays/reset-defaults',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, {});

  if (res5.status !== 200) {
    throw new Error(`Failed to reset defaults: HTTP ${res5.status}`);
  }
  console.log(`✓ Reset complete. ${res5.data.holidays.length} default holidays active.`);

  console.log('\n======================================================');
  console.log('ALL TESTS PASSED WITH 100% SUCCESS!');
  console.log('Academic Holidays, Festivals, and Dynamic Constraint Locking verified.');
  console.log('======================================================');
}

runTests().catch(err => {
  console.error('\n❌ TEST FAILED:', err);
  process.exit(1);
});

