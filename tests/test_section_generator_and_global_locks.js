const http = require('http');
const handleRequest = require('../server.js');

function request(path, method = 'GET', data = null) {
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: 'localhost',
      port: 3000,
      path,
      method,
      headers: { 'Content-Type': 'application/json' }
    };
    const req = http.request(opts, res => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: body.startsWith('{') || body.startsWith('[') ? JSON.parse(body) : body });
        } catch (e) {
          resolve({ status: res.statusCode, body });
        }
      });
    });
    req.on('error', reject);
    if (data) req.write(typeof data === 'string' ? data : JSON.stringify(data));
    req.end();
  });
}

async function runSectionTest() {
  let server = null;
  try {
    server = http.createServer(handleRequest);
    await new Promise((resolve, reject) => {
      server.once('error', err => {
        if (err.code === 'EADDRINUSE') {
          console.log('Using existing server on http://localhost:3000');
          server = null;
          resolve();
        } else {
          reject(err);
        }
      });
      server.listen(3000, resolve);
    });
    if (server) console.log('Section Test Server listening on http://localhost:3000');
  } catch (e) {
    console.log('Connecting to existing server on port 3000...');
  }

  try {
    console.log('\n--- 1. GET ALL SECTIONS ---');
    const secRes = await request('/api/sections');
    console.log('GET /api/sections Status:', secRes.status);
    const sections = secRes.body.sections || [];
    console.log(`Registered Sections (${sections.length}):`, sections.map(s => `${s.name} (${s.id})`));
    if (sections.length < 2) throw new Error('At least 2 sections required for testing.');

    console.log('\n--- 2. RESET GLOBAL LEDGER ---');
    const resetRes = await request('/api/sections/reset-ledger', 'POST');
    console.log('POST /api/sections/reset-ledger Status:', resetRes.status);

    console.log('\n--- 3. GENERATE SECTION A (SEC_IT_A) ---');
    const genARes = await request('/api/sections/generate', 'POST', { section_id: 'SEC_IT_A' });
    console.log('POST /api/sections/generate (SEC_IT_A) Status:', genARes.status, 'Response:', JSON.stringify(genARes.body));
    const recordsA = genARes.body.records || [];
    console.log(`Section A classes scheduled: ${recordsA.length}`);
    console.log('Section A Global Ledger locks registered:', genARes.body.global_ledger_summary);

    console.log('\n--- 4. INSPECT GLOBAL OCCUPANCY LEDGER AFTER SECTION A ---');
    const ledger1Res = await request('/api/sections/global-ledger');
    console.log('GET /api/sections/global-ledger Status:', ledger1Res.status);
    const ledger1 = ledger1Res.body.ledger;
    console.log(`Global Room Locks Active: ${ledger1.room_locks.length}`);
    console.log(`Global Teacher Locks Active: ${ledger1.teacher_locks.length}`);
    const sampleRoomLock = ledger1.room_locks[0];
    console.log('Sample Room Lock:', `${sampleRoomLock.room_name} (${sampleRoomLock.room_id}) locked on ${sampleRoomLock.day} ${sampleRoomLock.start_time}-${sampleRoomLock.end_time} by "${sampleRoomLock.section_name}"`);

    console.log('\n--- 5. GENERATE SECTION B (SEC_IT_B) UNDER GLOBAL OCCUPANCY LOCKS ---');
    const genBRes = await request('/api/sections/generate', 'POST', { section_id: 'SEC_IT_B' });
    console.log('POST /api/sections/generate (SEC_IT_B) Status:', genBRes.status);
    const recordsB = genBRes.body.records || [];
    console.log(`Section B classes scheduled: ${recordsB.length}`);

    // Verify strict cross-section conflict prevention between Section A and Section B
    console.log('\n--- 6. VERIFY CROSS-SECTION HARD CONSTRAINTS (A vs B) ---');
    let crossRoomCollisions = 0;
    let crossTeacherCollisions = 0;

    for (const a of recordsA) {
      for (const b of recordsB) {
        if (a.day === b.day && !(a.end_time <= b.start_time || a.start_time >= b.end_time)) {
          if (a.room_id === b.room_id) {
            console.error(`CROSS-SECTION ROOM COLLISION DETECTED: Room ${a.room_name} on ${a.day} ${a.start_time}-${a.end_time} shared by ${a.section_name} and ${b.section_name}!`);
            crossRoomCollisions++;
          }
          if (a.teacher_id === b.teacher_id) {
            console.error(`CROSS-SECTION TEACHER COLLISION DETECTED: Teacher ${a.teacher_name} on ${a.day} ${a.start_time}-${a.end_time} shared by ${a.section_name} and ${b.section_name}!`);
            crossTeacherCollisions++;
          }
        }
      }
    }
    console.log(`Cross-Section Room Collisions: ${crossRoomCollisions} (Must be 0)`);
    console.log(`Cross-Section Teacher Collisions: ${crossTeacherCollisions} (Must be 0)`);
    if (crossRoomCollisions > 0 || crossTeacherCollisions > 0) {
      throw new Error('Global ledger failed: Cross-section room or teacher collision detected!');
    }

    console.log('\n--- 7. GENERATE ALL SECTIONS SIMULTANEOUSLY (GLOBAL BATCH SOLVER) ---');
    const genAllRes = await request('/api/sections/generate-all', 'POST');
    console.log('POST /api/sections/generate-all Status:', genAllRes.status);
    const allResult = genAllRes.body;
    console.log(`Total Sections Scheduled: ${allResult.total_sections}`);
    console.log(`Total Classes Generated: ${allResult.total_classes}`);
    console.log('Multi-Section Global Validation Result:');
    console.log('  - Valid (Conflict-Free):', allResult.validation.valid);
    console.log('  - Room Collisions:', allResult.validation.room_collisions);
    console.log('  - Teacher Collisions:', allResult.validation.teacher_collisions);
    console.log('  - Section Collisions:', allResult.validation.section_collisions);
    console.log('  - Capacity Deficits:', allResult.validation.capacity_deficits);

    if (!allResult.validation.valid) {
      console.error('Validation details:', allResult.validation);
      throw new Error('Multi-section global validation failed!');
    }

    console.log('\n--- 8. TEST CSV EXPORT WITH SECTION COLUMNS ---');
    const csvRes = await request('/api/sections/export-csv');
    console.log('GET /api/sections/export-csv Status:', csvRes.status);
    const header = csvRes.body.split('\n')[0];
    console.log('Export CSV Header:', header);
    if (!header.includes('section_id') || !header.includes('section_name')) {
      throw new Error('CSV must include section_id and section_name headers');
    }

    console.log('\n--- 9. TEST SECTION SAVE, DELETE, AND RESET-DEFAULTS ---');
    const testSec = {
      id: 'SEC_TEST_X',
      name: 'Test Mechanical Section',
      degree: 'B.Tech',
      branch: 'Mechanical Engineering',
      semester: '3rd Semester',
      student_strength: 50,
      subjects: [
        {
          subject_id: 'SUB_ME101',
          course_code: 'ME101',
          subject_name: 'Thermodynamics',
          type: 'Theory',
          duration_minutes: 60,
          weekly_hours: 3,
          teacher_id: 'T011',
          preferred_room_id: 'R101'
        }
      ]
    };
    const saveRes = await request('/api/sections/save', 'POST', { section: testSec });
    console.log('POST /api/sections/save Status:', saveRes.status);
    if (saveRes.status !== 200) throw new Error('Save section failed');

    const delRes = await request('/api/sections/delete', 'POST', { section_id: 'SEC_TEST_X' });
    console.log('POST /api/sections/delete Status:', delRes.status);
    if (delRes.status !== 200) throw new Error('Delete section failed');

    const resetSecRes = await request('/api/sections/reset-defaults', 'POST');
    console.log('POST /api/sections/reset-defaults Status:', resetSecRes.status);
    if (resetSecRes.status !== 200 || resetSecRes.body.sections.length < 4) {
      throw new Error('Reset defaults failed');
    }

    console.log('\n====================================================================');
    console.log('✓ SECTION-WISE TIMETABLE & GLOBAL LEDGER PASSED WITH 0 COLLISIONS!');
    console.log('====================================================================');
  } finally {
    if (server) server.close();
  }
}

runSectionTest().catch(err => {
  console.error(err);
  process.exit(1);
});
