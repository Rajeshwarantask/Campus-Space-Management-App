function compact(value) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function recordLabel(record) {
  const code = record?.code?.trim();
  const name = record?.name?.trim();
  if (!code || !name) return code || name || '';

  const codeKey = compact(code);
  const nameKey = compact(name);
  const sectionKey = compact(name.replace(/\byear\s+(\d+)\s+(?:section\s+)?([a-z0-9]+)$/i, 'Y$1$2')
    .replace(/\bsection\s+([a-z0-9]+)$/i, '$1'));
  const roomKey = compact(name.replace(/^(?:classroom|laboratory|lab|seminar hall|room)\b/i, ''));
  if (codeKey && [nameKey, sectionKey, roomKey].includes(codeKey)) return code;
  return `${code} · ${name}`;
}

export function roomOptionLabel(room) {
  const floor = String(room.floor ?? '').trim();
  return [room.building?.trim(), floor && `F${floor}`, room.code?.trim() || room.name?.trim()]
    .filter(Boolean).join(' - ');
}

export function facultyOptionLabel(faculty, departments) {
  const department = departments.find(item => item.id === faculty.department_id);
  return [faculty.display_name, department?.code || department?.name].filter(Boolean).join(' · ');
}
