import { recordLabel } from '../../domain/recordLabels';
import React, { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Alert, Button, Dialog, Field } from '../ui';

const LABELS = { student: 'Student', faculty: 'Faculty' };
const ERRORS = {
  not_authorized: 'Assignment is outside your permissions.',
  identity_already_exists: 'This account already has an assignment.',
  account_not_found: 'Confirmed account unavailable.',
  section_department_mismatch: 'Choose a section in this department.',
};

export default function AssignExistingAccount({ roles, departmentId, academicData, onAssigned }) {
  const [open, setOpen] = useState(false);
  const [targetRole, setTargetRole] = useState(roles[0]);
  const [lookup, setLookup] = useState('');
  const [account, setAccount] = useState(null);
  const [name, setName] = useState('');
  const [department, setDepartment] = useState(departmentId || '');
  const [section, setSection] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const departments = (academicData.departments || []).filter(item => item.is_active !== false
    && (!departmentId || item.id === departmentId));
  const sections = (academicData.sections || []).filter(item => item.is_active !== false
    && item.department_id === department && item.cohort_id);
  const terms = new Map((academicData.terms || []).map(term => [term.id, term.name]));

  function start() {
    setTargetRole(roles[0]);
    setDepartment(departmentId || '');
    setSection('');
    setLookup('');
    setAccount(null);
    setName('');
    setError('');
    setNotice('');
    setOpen(true);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (!account) {
        const { data, error: failure } = await supabase.rpc('find_unassigned_account', { p_lookup: lookup.trim() });
        if (failure) throw failure;
        if (data?.length !== 1) {
          setError('No unique confirmed unassigned account found.');
          return;
        }
        setAccount(data[0]);
        return;
      }
      const { error: failure } = await supabase.rpc('assign_existing_account', {
        p_user_id: account.id,
        p_role: targetRole,
        p_display_name: name.trim(),
        p_department_id: department,
        p_section_id: targetRole === 'student' ? section : null,
      });
      if (failure) throw failure;
      setOpen(false);
      setNotice(`${name.trim()} assigned as ${LABELS[targetRole].toLowerCase()}.`);
      onAssigned?.();
    } catch (failure) {
      setError(ERRORS[failure.message] || 'Account assignment unavailable.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Button type="button" variant="secondary" onClick={start}>Assign existing account</Button>
    {notice && <span role="status">{notice}</span>}
    {open && <Dialog title="Assign existing account" onClose={() => { if (!busy) setOpen(false); }}
      onSubmit={submit} footer={<>
        <Button type="button" variant="secondary" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
        <Button type="submit" loading={busy} disabled={account
          ? !name.trim() || !department || (targetRole === 'student' && !section)
          : !lookup.trim()}>{account ? 'Assign account' : 'Find account'}</Button>
      </>}>
      <Field label="Email or account ID">
        <input className="input" value={lookup} maxLength={320} required disabled={busy}
          onChange={event => { setLookup(event.target.value); setAccount(null); setError(''); }} />
      </Field>
      {account && <>
        <p>{account.email}{account.campus_id ? ` · ${account.campus_id}` : ''}</p>
        <Field label="Full name">
          <input className="input" value={name} required disabled={busy} onChange={event => setName(event.target.value)} />
        </Field>
        <Field label="Role">
          <select className="input" value={targetRole} disabled={busy || roles.length === 1}
            onChange={event => { setTargetRole(event.target.value); setSection(''); }}>
            {roles.map(role => <option key={role} value={role}>{LABELS[role]}</option>)}
          </select>
        </Field>
        <Field label="Department">
          <select className="input" value={department} required disabled={busy || Boolean(departmentId)}
            onChange={event => { setDepartment(event.target.value); setSection(''); }}>
            {!departmentId && <option value="">Choose a department</option>}
            {departments.map(item => <option key={item.id} value={item.id}>{recordLabel(item)}</option>)}
          </select>
        </Field>
        {targetRole === 'student' && <Field label="Section">
          <select className="input" value={section} required disabled={busy || !department}
            onChange={event => setSection(event.target.value)}>
            <option value="">Choose a section</option>
            {sections.map(item => <option key={item.id} value={item.id}>
              {[recordLabel(item), terms.get(item.term_id)].filter(Boolean).join(' · ')}
            </option>)}
          </select>
        </Field>}
      </>}
      {error && <Alert tone="clay" role="alert">{error}</Alert>}
    </Dialog>}
  </>;
}
