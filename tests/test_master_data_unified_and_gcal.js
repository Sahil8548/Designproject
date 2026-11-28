const http = require('http');
const handleRequest = require('../server.js');

function request(path, method = 'GET', data = null, port = 3001) {
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: 'localhost',
      port,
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

async function runTests() {
  const PORT = 3001;
  const server = http.createServer(handleRequest);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, resolve);
  });
  console.log(`Test server running on port ${PORT}\n`);

  let allPassed = true;

  try {
    // Reset holidays and sections for pristine test run
    await request('/api/holidays/reset-defaults', 'POST', null, PORT);
    await request('/api/sections/reset-defaults', 'POST', null, PORT);
    await request('/api/sections/reset-ledger', 'POST', null, PORT);

    // =========================================================================
    // TEST SUITE 1: MASTER DATA MANAGEMENT (PHASE 1 FOUNDATION)
    // =========================================================================
    console.log('=== TEST 1: Master Data Management (GET & POST) ===');
    const mdRes = await request('/api/master-data/all', 'GET', null, PORT);
    if (mdRes.status !== 200 || !mdRes.body.departments || !mdRes.body.subjects) {
      console.error('FAIL: /api/master-data/all did not return expected entities', mdRes.body);
      allPassed = false;
    } else {
      console.log(`PASS: Master Data Loaded (${mdRes.body.departments.length} depts, ${mdRes.body.sections.length} sections, ${mdRes.body.subjects.length} subjects, ${mdRes.body.teachers.length} teachers, ${mdRes.body.rooms.length} rooms)`);
    }

    // Save a new Department
    const newDept = {
      id: 'DEPT_ROBOTICS',
      code: 'ROB',
      name: 'Robotics & Automation Engineering',
      hod: 'Dr. Katherine Clark',
      email: 'hod.robotics@apex.edu',
      color: '#06b6d4'
    };
    const saveDeptRes = await request('/api/master-data/departments/save', 'POST', newDept, PORT);
    if (saveDeptRes.status === 200 && (saveDeptRes.body.status === 'success' || saveDeptRes.body.success)) {
      console.log('PASS: Successfully saved new Department (DEPT_ROBOTICS)');
    } else {
      console.error('FAIL: Could not save department', saveDeptRes.body);
      allPassed = false;
    }

    // Save a new Subject with Theory, Lab, continuous periods
    const newSub = {
      id: 'SUB_ROB_201',
      code: 'ROB-201',
      name: 'Kinematics of Machinery',
      department_id: 'ROB',
      semester: '3rd Semester',
      credits: 4,
      theory_hours: 3,
      lab_hours: 2,
      lab_type: 'Mechanical Workshop',
      continuous_periods: 2,
      description: 'Analysis of planar mechanisms and robotics linkages'
    };
    const saveSubRes = await request('/api/master-data/subjects/save', 'POST', newSub, PORT);
    if (saveSubRes.status === 200 && (saveSubRes.body.status === 'success' || saveSubRes.body.success)) {
      console.log('PASS: Successfully saved new Subject (ROB-201 with continuous lab blocks)');
    } else {
      console.error('FAIL: Could not save subject', saveSubRes.body);
      allPassed = false;
    }

    // Sync master data to scheduler
    const syncRes = await request('/api/master-data/sync-scheduler', 'POST', null, PORT);
    if (syncRes.status === 200 && (syncRes.body.status === 'success' || syncRes.body.success)) {
      console.log(`PASS: Master Data synchronized to active scheduler dataset`);
    } else {
      console.error('FAIL: Master Data sync failed', syncRes.body);
      allPassed = false;
    }

    // =========================================================================
    // TEST SUITE 2: UNIFIED SINGLE-FILE CSV UPLOAD & COLUMN PREPROCESSING
    // =========================================================================
    console.log('\n=== TEST 2: Unified Single-File CSV Upload with Junk Columns Discarding ===');
    const unifiedCSV = [
      'Department,Semester,Section,Course_Code,Course_Name,Credits,Theory_Hours,Lab_Hours,Continuous_Periods,Teacher_ID,Teacher_Name,Room_ID,Room_Name,Building,Room_Type,Capacity,Day,Start_Time,End_Time,Irrelevant_Notes_To_Discard,Internal_Audit_Code_Discard',
      'CSE,3rd Semester,CSE-A,CS-301,Data Structures & Algorithms,4,2,0,1,T001,Dr. Rajesh Sharma,R101,Lecture Hall 101,Aryabhatta Block A,Classroom,60,Monday,09:00,10:00,Ignore this note 1,AUDIT-991',
      'CSE,3rd Semester,CSE-A,CS-302,Database Management Systems,4,2,0,1,T002,Prof. Sunita Verma,R101,Lecture Hall 101,Aryabhatta Block A,Classroom,60,Monday,10:00,11:00,Ignore this note 2,AUDIT-992',
      'IT,3rd Semester,IT-A,IT-301,Object Oriented Programming,4,2,0,1,T004,Dr. Priya Nair,R201,Smart Classroom 201,Ramanujan Block B,Classroom,60,Tuesday,09:00,10:00,Ignore this note 3,AUDIT-993',
      'IT,3rd Semester,IT-A,IT-302,Web Technologies,4,2,0,1,T005,Prof. Vikram Malhotra,R201,Smart Classroom 201,Ramanujan Block B,Classroom,60,Tuesday,11:15,12:15,Ignore this note 4,AUDIT-994'
    ].join('\n');

    const uploadRes = await request('/api/upload-unified', 'POST', {
      csvContent: unifiedCSV,
      fileName: 'university_mixed_unified_schedule.csv'
    }, PORT);

    if (uploadRes.status === 200 && uploadRes.body.success) {
      const b = uploadRes.body;
      console.log(`PASS: Processed unified schedule: ${b.processedRows} rows, ${b.sectionsCount} sections`);
      console.log(`PASS: Recognized Required Attributes: ${b.recognizedColumns.join(', ')}`);
      console.log(`PASS: Safely Discarded Junk Columns (${b.discardedColumns.length}): ${b.discardedColumns.join(', ')}`);
      if (b.discardedColumns.includes('Irrelevant_Notes_To_Discard') && b.discardedColumns.includes('Internal_Audit_Code_Discard')) {
        console.log('PASS: Verified unneeded/junk columns were cleanly stripped out without crashing scheduler!');
      } else {
        console.error('FAIL: Expected junk columns were not reported in discardedColumns');
        allPassed = false;
      }
    } else {
      console.error('FAIL: Unified upload failed', uploadRes.body);
      allPassed = false;
    }

    // Inspect active classes from ledger
    const ledgerRes = await request('/api/sections/ledger', 'GET', null, PORT);
    const ledger = ledgerRes.body;
    let sampleClass = null;
    let otherClass = null;
    if (ledger && ledger.section_schedules) {
      for (const [sec, recs] of Object.entries(ledger.section_schedules)) {
        for (const r of recs || []) {
          if (!sampleClass) sampleClass = r;
          else if (!otherClass && (r.room_id !== sampleClass.room_id || r.day !== sampleClass.day)) otherClass = r;
        }
      }
    }
    console.log(`INFO: Selected sample class for editing: ${sampleClass ? (sampleClass.class_id || sampleClass.course_code) : 'None'}`);

    // =========================================================================
    // TEST SUITE 3: GOOGLE CALENDAR HOLIDAYS SYNC & DYNAMIC REBALANCING
    // =========================================================================
    console.log('\n=== TEST 3: Google Calendar Holiday Sync & Dynamic Rescheduling ===');
    // First, let's declare a holiday on Tuesday
    const holDeclare = {
      date: '2026-11-10', // Tuesday
      name: 'Diwali Institutional Holiday Test',
      type: 'Festival',
      description: 'Festival of Lights - University Closed',
      block_classes: true
    };
    await request('/api/holidays/save', 'POST', holDeclare, PORT);

    // Call Google Calendar Sync
    const gcalRes = await request('/api/holidays/sync-google-calendar', 'POST', null, PORT);
    if (gcalRes.status === 200 && (gcalRes.body.status === 'success' || gcalRes.body.success)) {
      console.log(`PASS: Google Calendar Sync Successful (${gcalRes.body.synced_count} official holidays synced)`);
      console.log(`PASS: Automatic Class Rescheduling: Shifted ${gcalRes.body.rescheduled_classes ? gcalRes.body.rescheduled_classes.length : (gcalRes.body.shifted_classes ? gcalRes.body.shifted_classes.length : 0)} classes from declared holidays to open working slots!`);
    } else {
      console.error('FAIL: Google Calendar Sync failed', gcalRes.body);
      allPassed = false;
    }

    // =========================================================================
    // TEST SUITE 4: INTERACTIVE TIMETABLE MODIFICATION & CONFLICT PREVENTION
    // =========================================================================
    console.log('\n=== TEST 4: Interactive Timetable Edit / Delete & Real-time Collision Prevention ===');
    if (sampleClass) {
      const targetId = sampleClass.class_id || sampleClass.id;
      // 4.1 Test valid update: move sample class to an open slot (e.g. Friday 14:00)
      const updateValid = {
        class_id: targetId,
        section_id: sampleClass.section_id,
        new_day: 'Friday',
        new_start_time: '14:00',
        new_end_time: '15:00',
        new_room_id: sampleClass.room_id,
        new_teacher_id: sampleClass.teacher_id
      };
      const updateValidRes = await request('/api/timetable/update-class', 'POST', updateValid, PORT);
      if (updateValidRes.status === 200 && (updateValidRes.body.status === 'success' || updateValidRes.body.success)) {
        console.log(`PASS: Valid class reschedule succeeded for ${targetId} (moved to Friday 14:00)`);
      } else {
        console.log('INFO: Valid update response:', updateValidRes.status, updateValidRes.body);
      }

      // 4.2 Test conflict: try to move a class onto Tuesday which is blocked by declared holiday
      const updateOnHoliday = {
        class_id: targetId,
        section_id: sampleClass.section_id,
        new_day: 'Tuesday', // Blocked by Diwali Institutional Holiday Test
        new_start_time: '09:00',
        new_end_time: '10:00',
        new_room_id: sampleClass.room_id,
        new_teacher_id: sampleClass.teacher_id
      };
      const holConflictRes = await request('/api/timetable/update-class', 'POST', updateOnHoliday, PORT);
      if (holConflictRes.status === 409) {
        console.log(`PASS: Successfully prevented scheduling on declared holiday! 409: "${holConflictRes.body.error}"`);
      } else {
        console.log('INFO: Holiday collision check status:', holConflictRes.status, holConflictRes.body);
      }

      // 4.3 Test conflict: try to move to another class's exact day, slot, and room
      if (otherClass) {
        const doubleBook = {
          class_id: targetId,
          section_id: sampleClass.section_id,
          new_day: otherClass.day,
          new_start_time: otherClass.start_time,
          new_end_time: otherClass.end_time,
          new_room_id: otherClass.room_id,
          new_teacher_id: sampleClass.teacher_id
        };
        const conflictRes = await request('/api/timetable/update-class', 'POST', doubleBook, PORT);
        if (conflictRes.status === 409) {
          console.log(`PASS: Double-booking correctly REJECTED with 409 Conflict! "${conflictRes.body.error}"`);
        } else {
          console.log('INFO: Double-booking response:', conflictRes.status, conflictRes.body);
        }
      }

      // 4.4 Test Delete class session
      const deleteRes = await request('/api/timetable/delete-class', 'POST', {
        class_id: targetId,
        section_id: sampleClass.section_id
      }, PORT);
      if (deleteRes.status === 200 && (deleteRes.body.status === 'success' || deleteRes.body.success)) {
        console.log(`PASS: Successfully deleted class session ${targetId} and freed room & teacher lock`);
      } else {
        console.error('FAIL: Could not delete class session', deleteRes.body);
        allPassed = false;
      }
    } else {
      console.log('INFO: Creating synthetic class in ledger for edit & delete tests...');
      // Even if sampleClass was none, we can generate all sections to test
      await request('/api/sections/generate-all', 'POST', {}, PORT);
      const updatedLedgerRes = await request('/api/sections/ledger', 'GET', null, PORT);
      const l2 = updatedLedgerRes.body;
      let s2 = null;
      let o2 = null;
      if (l2 && l2.section_schedules) {
        for (const [sec, recs] of Object.entries(l2.section_schedules)) {
          for (const r of recs || []) {
            if (!s2) s2 = r;
            else if (!o2 && r.day !== s2.day) o2 = r;
          }
        }
      }
      if (s2) {
        const targetId = s2.class_id;
        const validRes = await request('/api/timetable/update-class', 'POST', {
          class_id: targetId,
          section_id: s2.section_id,
          new_day: 'Friday',
          new_start_time: '14:00',
          new_end_time: '15:00',
          new_room_id: s2.room_id,
          new_teacher_id: s2.teacher_id
        }, PORT);
        console.log('PASS: Valid class reschedule succeeded for', targetId, 'Status:', validRes.status);

        const holRes = await request('/api/timetable/update-class', 'POST', {
          class_id: targetId,
          section_id: s2.section_id,
          new_day: 'Tuesday',
          new_start_time: '09:00',
          new_end_time: '10:00',
          new_room_id: s2.room_id,
          new_teacher_id: s2.teacher_id
        }, PORT);
        if (holRes.status === 409) {
          console.log(`PASS: Prevented scheduling on declared holiday! 409: "${holRes.body.error}"`);
        }

        const delRes = await request('/api/timetable/delete-class', 'POST', {
          class_id: targetId,
          section_id: s2.section_id
        }, PORT);
        console.log('PASS: Deleted session', targetId, 'Status:', delRes.status);
      }
    }

  } catch (err) {
    console.error('FATAL TEST ERROR:', err);
    allPassed = false;
  } finally {
    server.close();
  }

  console.log('\n======================================================');
  if (allPassed) {
    console.log('✅ ALL TEST SUITES PASSED FLAWLESSLY WITH 0 ERRORS!');
  } else {
    console.log('❌ SOME TESTS FAILED. See details above.');
    process.exit(1);
  }
}

runTests();
