const fs = require('node:fs');
const path = require('node:path');

const parts = [
  'pre-repair-snapshot.sql',
  'migrations/202611250001_hr_rosters_and_documents.sql',
  'migrations/202611260001_payroll_adjustment_items.sql',
  'migrations/202612260001_security_hardening.sql',
  'migrations/202612270001_restrict_trigger_function_execution.sql',
  'migrations/202612280001_consolidate_read_policies.sql',
  'migrations/202612290001_fix_trigger_search_path.sql',
];
function buildRepair() {
  let sql = '-- One-time repair for the existing WorkTime project. Review before running.\n' +
    '-- The transaction rolls back on error. No employee data is changed.\nbegin;\n';
  for (const part of parts) sql += `\n-- ${part}\n${fs.readFileSync(path.join('supabase', part), 'utf8')}\n`;
  return sql + '\ncommit;\n';
}
const target = 'supabase/apply-worktime-repair.sql';
if (process.argv.includes('--check')) {
  const normalize = s => s.replace(/\r\n/g, '\n');
  if (normalize(fs.readFileSync(target, 'utf8')) !== normalize(buildRepair())) {
    throw new Error('Repair SQL is out of date. Run node build-worktime-repair.js');
  }
} else {
  fs.writeFileSync(target, buildRepair());
}
