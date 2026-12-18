import { beforeAll, describe, expect, it } from 'vitest';
import initSqlJs from 'sql.js';
import { createRepository } from '../src/db/repository.js';
import { STATUS, MAX_FILE_BYTES } from '../src/domain/constants.js';

let SQL;
const BASE = '2026-06-15T10:00:00.000Z';

beforeAll(async () => {
  SQL = await initSqlJs();
});

function makeRepo({ seed = true, start = BASE } = {}) {
  let current = new Date(start).getTime();
  const repo = createRepository({ SQL, seed, now: () => new Date(current) });
  return {
    repo,
    advance(ms = 60000) {
      current += ms;
      return new Date(current).toISOString();
    },
    set(iso) {
      current = new Date(iso).getTime();
    },
  };
}

function ids(repo) {
  const s = repo.getState();
  const user = (name) => s.users.find((u) => u.name === name).id;
  const dept = (name) => s.departments.find((d) => d.name === name).id;
  const typology = (name) => s.typologies.find((t) => t.name === name).id;
  const resolution = (typologyName, name) => {
    const t = typology(typologyName);
    return s.resolutions.find((r) => r.typology_id === t && r.name === name).id;
  };
  const incident = (code) => s.incidents.find((i) => i.code === code).id;
  return { user, dept, typology, resolution, incident, raw: s };
}

function file(name = 'prueba.txt', content = 'hola') {
  return { name, type: 'text/plain', data: new TextEncoder().encode(content) };
}

describe('creación de incidencias', () => {
  it('crea la incidencia en estado Creada, con histórico y acuse al originante y al departamento', () => {
    const { repo, advance } = makeRepo();
    const { user, dept, typology } = ids(repo);
    advance();
    const before = repo.listNotifications(user('Elena Vargas')).length;
    const id = repo.createIncident(user('Elena Vargas'), {
      title: '  Nueva incidencia de prueba  ',
      description: 'Descripción de prueba',
      typologyId: typology('Avería informática'),
      departmentId: dept('Sistemas'),
    });
    const detail = repo.getIncidentDetail(id);
    expect(detail.incident.code).toBe('INC-00018');
    expect(detail.incident.title).toBe('Nueva incidencia de prueba');
    expect(detail.incident.status).toBe(STATUS.CREATED);
    expect(detail.incident.assignee_id).toBeNull();
    expect(detail.statusHistory.map((row) => row.status)).toEqual([STATUS.CREATED]);
    expect(detail.history.map((row) => row.type)).toEqual(['created']);

    // Originante: acuse de recibo personal + notificación al buzón del departamento destinatario
    const personal = repo.listNotifications(user('Elena Vargas'));
    expect(personal.length).toBe(before + 1);
    expect(personal[0].event).toBe('created');
    expect(personal[0].recipient_type).toBe('user');

    const sistemas = repo.getState().users.find((u) => u.name === 'Lucía Fernández');
    const deptNotifications = repo.listNotifications(sistemas.id);
    expect(deptNotifications[0].event).toBe('created');
    expect(deptNotifications[0].recipient_type).toBe('department');
    expect(deptNotifications[0].recipient_email).toBe('sistemas@incidia.local');
  });

  it('valida campos obligatorios, tipología, departamento y adjuntos', () => {
    const { repo } = makeRepo();
    const { user, dept, typology } = ids(repo);
    const base = {
      title: 'Título',
      description: 'Descripción',
      typologyId: typology('Avería informática'),
      departmentId: dept('Sistemas'),
    };
    expect(() => repo.createIncident(user('Elena Vargas'), { ...base, title: '   ' })).toThrow(/título/i);
    expect(() => repo.createIncident(user('Elena Vargas'), { ...base, description: '' })).toThrow(/explicativo/i);
    expect(() => repo.createIncident(user('Elena Vargas'), { ...base, typologyId: 9999 })).toThrow(/tipología/i);
    expect(() => repo.createIncident(user('Elena Vargas'), { ...base, departmentId: 9999 })).toThrow(/departamento/i);
    expect(() =>
      repo.createIncident(user('Elena Vargas'), {
        ...base,
        attachments: [{ name: 'grande.bin', type: 'application/octet-stream', data: new Uint8Array(MAX_FILE_BYTES + 1) }],
      }),
    ).toThrow(/3 MB/);
    expect(() =>
      repo.createIncident(user('Elena Vargas'), {
        ...base,
        attachments: Array.from({ length: 6 }, (_, i) => file(`f${i}.txt`)),
      }),
    ).toThrow(/máximo 5/);
    // Un usuario inactivo no puede actuar
    const inactivo = repo.getState().users.find((u) => u.name === 'Andrés Gil');
    expect(() => repo.createIncident(inactivo.id, base)).toThrow(/desactivado/i);
  });
});

describe('flujo completo: aceptar, resolver, rechazar y cerrar', () => {
  it('sigue las reglas de permisos y estados, y guarda todos los estados y timestamps', () => {
    const { repo, advance, set } = makeRepo();
    const { user, dept, typology, resolution, raw } = ids(repo);
    set(BASE);
    advance(1000);
    const elena = user('Elena Vargas');
    const lucia = user('Lucía Fernández');
    const diego = user('Diego Romero');
    const sara = user('Sara Molina');
    const carlos = user('Carlos Ruiz');
    advance(1000);
    const id = repo.createIncident(elena, {
      title: 'Incidencia de flujo',
      description: 'Prueba del flujo completo',
      typologyId: typology('Avería informática'),
      departmentId: dept('Sistemas'),
    });
    // Elena añade a Lucía como seguidora; Lucía se añade a sí misma no (ya lo es)
    advance(1000);
    repo.addFollower(elena, id, lucia);

    // Aceptar: solo alguien del departamento destinatario
    advance(1000);
    expect(() => repo.acceptIncident(elena, id)).toThrow(/departamento destinatario/i);
    expect(() => repo.acceptIncident(carlos, id)).toThrow(/departamento destinatario/i);
    repo.acceptIncident(diego, id);
    let detail = repo.getIncidentDetail(id);
    expect(detail.incident.status).toBe(STATUS.IN_PROGRESS);
    expect(detail.incident.assignee_id).toBe(diego);
    expect(detail.incident.accepted_at).not.toBeNull();
    expect(() => repo.acceptIncident(sara, id)).toThrow(/Creada/);

    // Notificación de actualización: originante + seguidores (el asignado es quien actúa)
    const elenaNotifs = repo.listNotifications(elena).filter((n) => n.incident_id === id && n.event === 'accepted');
    expect(elenaNotifs).toHaveLength(1);
    const luciaNotifs = repo.listNotifications(lucia).filter((n) => n.incident_id === id && n.event === 'accepted');
    expect(luciaNotifs).toHaveLength(1);

    // Resolución: solo el asignado, con resolución de la tipología actual
    advance(1000);
    expect(() => repo.submitResolution(elena, id, resolution('Avería informática', 'Resuelto por configuración'), 'x')).toThrow(/asignada/i);
    expect(() => repo.submitResolution(diego, id, resolution('Acceso y permisos', 'Permisos concedidos'), 'x')).toThrow(/no está disponible/i);
    expect(() => repo.submitResolution(diego, id, resolution('Avería informática', 'Resuelto por configuración'), '  ')).toThrow(/explicación/i);
    repo.submitResolution(diego, id, resolution('Avería informática', 'Resuelto por configuración'), 'Reiniciado el servicio');
    detail = repo.getIncidentDetail(id);
    expect(detail.incident.status).toBe(STATUS.PENDING_CLOSE);
    expect(detail.incident.resolution_text).toBe('Reiniciado el servicio');
    expect(detail.incident.pending_close_at).not.toBeNull();

    // Aviso de cierre pendiente: solo al originante
    const notifiedAtPending = repo
      .listNotifications(elena)
      .filter((n) => n.incident_id === id && n.event === 'close_requested');
    expect(notifiedAtPending).toHaveLength(1);
    expect(repo.listNotifications(lucia).filter((n) => n.incident_id === id && n.event === 'close_requested')).toHaveLength(0);

    // Confirmar / rechazar: solo el originante
    advance(1000);
    expect(() => repo.confirmClose(diego, id)).toThrow(/abrió la incidencia/i);
    expect(() => repo.rejectClose(diego, id, 'motivo')).toThrow(/abrió la incidencia/i);
    expect(() => repo.rejectClose(elena, id, '   ')).toThrow(/motivo/i);

    // Rechazo: vuelve a En curso, limpia la resolución y avisa al responsable (Lucía)
    advance(1000);
    const rejectResult = repo.rejectClose(elena, id, 'El error sigue apareciendo');
    expect(rejectResult.managerNotified).toBe(true);
    detail = repo.getIncidentDetail(id);
    expect(detail.incident.status).toBe(STATUS.IN_PROGRESS);
    expect(detail.incident.resolution_id).toBeNull();
    expect(detail.incident.resolution_text).toBeNull();
    expect(detail.incident.assignee_id).toBe(diego);
    const managerNotif = repo
      .listNotifications(lucia)
      .filter((n) => n.incident_id === id && n.event === 'close_rejected');
    expect(managerNotif).toHaveLength(1);
    expect(managerNotif[0].recipient_type).toBe('user');
    expect(managerNotif[0].recipient_id).toBe(lucia);

    // No se puede cambiar la tipología mientras hay cierre pendiente
    advance(1000);
    repo.submitResolution(diego, id, resolution('Avería informática', 'Resuelto por configuración'), 'Segundo intento');
    expect(() =>
      repo.changeTypology(lucia, id, typology('Acceso y permisos')),
    ).toThrow(/propuesta de cierre pendiente/i);
    advance(1000);
    repo.rejectClose(elena, id, 'Sigue sin funcionar');
    advance(1000);
    repo.submitResolution(diego, id, resolution('Avería informática', 'Escalado a proveedor'), 'Escalado al proveedor');
    advance(1000);
    repo.confirmClose(elena, id);
    detail = repo.getIncidentDetail(id);
    expect(detail.incident.status).toBe(STATUS.CLOSED);
    expect(detail.incident.closed_at).not.toBeNull();

    // Todos los estados por los que pasa quedan registrados con su timestamp
    expect(detail.statusHistory.map((row) => row.status)).toEqual([
      STATUS.CREATED,
      STATUS.IN_PROGRESS,
      STATUS.PENDING_CLOSE,
      STATUS.IN_PROGRESS,
      STATUS.PENDING_CLOSE,
      STATUS.IN_PROGRESS,
      STATUS.PENDING_CLOSE,
      STATUS.CLOSED,
    ]);
    for (const row of detail.statusHistory) {
      expect(Number.isNaN(new Date(row.changed_at).getTime())).toBe(false);
    }
    expect(detail.incident.created_at < detail.incident.accepted_at).toBe(true);

    // Notificaciones de cierre: asignado y seguidores (el originante es quien actúa)
    expect(repo.listNotifications(diego).filter((n) => n.incident_id === id && n.event === 'closed')).toHaveLength(1);
    expect(repo.listNotifications(lucia).filter((n) => n.incident_id === id && n.event === 'closed')).toHaveLength(1);
    expect(repo.listNotifications(elena).filter((n) => n.incident_id === id && n.event === 'closed')).toHaveLength(0);

    // Una vez cerrada no se acepta, resuelve, reasigna ni cambia tipología
    expect(() => repo.acceptIncident(sara, id)).toThrow();
    expect(() => repo.submitResolution(diego, id, resolution('Avería informática', 'Duplicado'), 'x')).toThrow(/En curso/);
    expect(() => repo.reassignIncident(lucia, id, dept('Mantenimiento'))).toThrow(/cerrada/i);
    expect(() => repo.changeTypology(lucia, id, typology('Acceso y permisos'))).toThrow(/cerrada/i);

    // El comentario sobre una incidencia cerrada se permite y notifica a asignado y seguidores
    advance(1000);
    repo.addComment(sara, id, 'Aportación posterior al cierre');
    expect(repo.listNotifications(diego).some((n) => n.incident_id === id && n.event === 'comment')).toBe(true);
    expect(repo.listNotifications(lucia).some((n) => n.incident_id === id && n.event === 'comment')).toBe(true);
    expect(repo.listNotifications(elena).some((n) => n.incident_id === id && n.event === 'comment')).toBe(true);
    // Quien comenta no se notifica a sí mismo
    expect(repo.listNotifications(sara).some((n) => n.incident_id === id && n.event === 'comment')).toBe(false);
    expect(repo.getIncidentDetail(id).comments.at(-1).body).toBe('Aportación posterior al cierre');

    // Estado final esperado de los datos semilla + la nueva incidencia
    expect(raw.incidents.length).toBe(17);
  });

  it('avisa igualmente al responsable cuando es también la persona asignada', () => {
    const { repo, advance, set } = makeRepo();
    const { user, dept, typology, resolution, incident } = ids(repo);
    set(BASE);
    advance();
    // INC-00008: Dirección General, originante Nuria, asignada a Elena (responsable del departamento)
    const id = incident('INC-00008');
    repo.rejectClose(user('Nuria Sanz'), id, 'Falta concreción');
    const detail = repo.getIncidentDetail(id);
    expect(detail.incident.assignee_id).toBe(user('Elena Vargas'));
    expect(detail.incident.department_manager_id).toBe(user('Elena Vargas'));
    const notifications = repo
      .listNotifications(user('Elena Vargas'))
      .filter((n) => n.incident_id === id && n.event === 'close_rejected');
    expect(notifications).toHaveLength(1);
    expect(notifications[0].recipient_type).toBe('user');
  });

  it('si el departamento no tiene responsable, el rechazo se registra sin notificación y lo indica', () => {
    const { repo, advance, set } = makeRepo();
    const { user, dept, typology, resolution } = ids(repo);
    set(BASE);
    advance();
    const elena = user('Elena Vargas');
    const nuevoDepto = repo.createDepartment(elena, { name: 'Sin Jefatura', email: 'sinjefatura@incidia.local' });
    const nuevoUsuario = repo.createUser(elena, {
      name: 'Persona Nueva',
      email: 'persona.nueva@incidia.local',
      departmentId: nuevoDepto,
      isAdmin: false,
    });
    const id = repo.createIncident(user('Elena Vargas'), {
      title: 'Sin responsable',
      description: 'Departamento sin responsable asignado',
      typologyId: typology('Avería informática'),
      departmentId: nuevoDepto,
    });
    advance();
    repo.acceptIncident(nuevoUsuario, id);
    advance();
    repo.submitResolution(nuevoUsuario, id, resolution('Avería informática', 'Duplicado'), 'Duplicada');
    advance();
    const result = repo.rejectClose(user('Elena Vargas'), id, 'No es duplicada');
    expect(result.managerNotified).toBe(false);
    expect(result.departmentName).toBe('Sin Jefatura');
    expect(repo.getIncidentDetail(id).incident.status).toBe(STATUS.IN_PROGRESS);
    expect(repo.listNotifications(nuevoUsuario).filter((n) => n.event === 'close_rejected')).toHaveLength(0);
  });
});

describe('seguidores, comentarios y adjuntos', () => {
  it('registra quién añade a cada seguidor y aplica las reglas de retirada', () => {
    const { repo, advance, set } = makeRepo();
    const { user, incident } = ids(repo);
    set(BASE);
    advance();
    const id = incident('INC-00003'); // Sistemas: originante Cristina, asignada Sara, seguidor Diego
    const elena = user('Elena Vargas');
    const ivan = user('Iván Torres');
    const diego = user('Diego Romero');
    const sara = user('Sara Molina'); // asignada, no responsable
    const lucia = user('Lucía Fernández'); // responsable de Sistemas

    // Cualquiera puede autoañadirse o añadir a otros
    repo.addFollower(elena, id, elena);
    repo.addFollower(elena, id, ivan);
    let detail = repo.getIncidentDetail(id);
    const ivanRow = detail.followers.find((f) => f.user_id === ivan);
    expect(ivanRow.added_by).toBe(elena);
    expect(ivanRow.added_by_name).toBe('Elena Vargas');
    const elenaRow = detail.followers.find((f) => f.user_id === elena);
    expect(elenaRow.added_by).toBe(elena);
    expect(() => repo.addFollower(elena, id, ivan)).toThrow(/ya sigue/i);
    expect(detail.history.filter((h) => h.type === 'follower_added').length).toBe(3);

    // Un usuario cualquiera no puede retirar a un seguidor que no añadió ni es él mismo
    expect(() => repo.removeFollower(ivan, id, elena)).toThrow(/Solo puedes dejar de seguir/i);
    // Quien añadió puede retirar; el propio seguidor puede salir; el responsable puede retirar
    advance();
    repo.removeFollower(elena, id, ivan);
    expect(() => repo.removeFollower(elena, id, ivan)).toThrow(/no sigue/i);
    advance();
    repo.removeFollower(elena, id, elena);
    advance();
    repo.removeFollower(lucia, id, diego);
    detail = repo.getIncidentDetail(id);
    expect(detail.followers.map((f) => f.user_id)).not.toContain(ivan);
    expect(detail.followers.map((f) => f.user_id)).not.toContain(diego);
    expect(detail.history.filter((h) => h.type === 'follower_removed').length).toBe(3);

    // No se puede añadir a un usuario inactivo
    const inactivo = repo.getState().users.find((u) => u.name === 'Andrés Gil');
    expect(() => repo.addFollower(elena, id, inactivo.id)).toThrow(/desactivado/i);
  });

  it('guarda comentarios con adjuntos y notifica a originante, asignado y seguidores salvo al autor', () => {
    const { repo, advance, set } = makeRepo();
    const { user, incident } = ids(repo);
    set(BASE);
    advance();
    const id = incident('INC-00003');
    const cristina = user('Cristina León'); // originante
    const sara = user('Sara Molina'); // asignada
    const diego = user('Diego Romero'); // seguidor
    const elena = user('Elena Vargas');

    // Elena (ajena a la incidencia) añade información con adjunto
    advance();
    expect(() => repo.addComment(elena, id, '   ', [])).toThrow(/comentario o adjunta/i);
    repo.addComment(elena, id, 'Adjunto el error exacto', [file('error.txt', 'detalle')]);
    const detail = repo.getIncidentDetail(id);
    const comment = detail.comments.at(-1);
    expect(comment.user_name).toBe('Elena Vargas');
    const attachment = detail.attachments.find((a) => a.comment_id === comment.id);
    expect(attachment.filename).toBe('error.txt');
    expect(attachment.uploaded_by_name).toBe('Elena Vargas');
    const bytes = repo.getAttachment(elena, attachment.id);
    expect(new TextDecoder().decode(bytes.data)).toBe('detalle');

    for (const recipient of [cristina, sara, diego]) {
      expect(repo.listNotifications(recipient).some((n) => n.incident_id === id && n.event === 'comment')).toBe(true);
    }
    expect(repo.listNotifications(elena).filter((n) => n.incident_id === id && n.event === 'comment')).toHaveLength(0);

    // Solo adjuntos, sin texto, también es válido
    advance();
    repo.addComment(sara, id, '', [file('captura.png', 'png')]);
    expect(repo.getIncidentDetail(id).comments.at(-1).body).toBe('');
  });
});

describe('re asignación y cambio de tipología', () => {
  it('solo el responsable del departamento actual puede reasignar; se anula el asignado y se reinicia el flujo', () => {
    const { repo, advance, set } = makeRepo();
    const { user, dept, typology, incident } = ids(repo);
    set(BASE);
    advance();
    const id = incident('INC-00003'); // Sistemas, asignada a Sara (En curso), seguidor Diego
    const lucia = user('Lucía Fernández'); // responsable de Sistemas
    const carlos = user('Carlos Ruiz'); // responsable de Mantenimiento (otro)
    const cristina = user('Cristina León'); // originante
    const diego = user('Diego Romero'); // seguidor

    expect(() => repo.reassignIncident(carlos, id, dept('Mantenimiento'))).toThrow(/responsable del departamento actual/i);
    expect(() => repo.reassignIncident(lucia, id, dept('Sistemas'))).toThrow(/ya pertenece/i);

    const mantBefore = repo
      .listNotifications(user('Raúl Ortega'))
      .filter((n) => n.incident_id === id && n.event === 'reassigned').length;
    advance();
    repo.reassignIncident(lucia, id, dept('Mantenimiento'));

    const detail = repo.getIncidentDetail(id);
    expect(detail.incident.department_id).toBe(dept('Mantenimiento'));
    expect(detail.incident.status).toBe(STATUS.CREATED);
    expect(detail.incident.assignee_id).toBeNull();
    expect(detail.incident.accepted_at).toBeNull();
    expect(detail.incident.resolution_id).toBeNull();
    expect(detail.statusHistory.at(-1).status).toBe(STATUS.CREATED);
    expect(detail.statusHistory).toHaveLength(3); // Creada, En curso, Creada (re asignada)
    // Los seguidores se conservan
    expect(detail.followers.some((f) => f.user_id === diego)).toBe(true);

    // Aviso al originante y al buzón del nuevo departamento (no a seguidores ni al departamento anterior)
    const originatorNotif = repo
      .listNotifications(cristina)
      .filter((n) => n.incident_id === id && n.event === 'reassigned');
    expect(originatorNotif).toHaveLength(1);
    expect(originatorNotif[0].recipient_type).toBe('user');
    const newDeptNotif = repo
      .listNotifications(user('Raúl Ortega'))
      .filter((n) => n.incident_id === id && n.event === 'reassigned');
    expect(newDeptNotif).toHaveLength(mantBefore + 1);
    expect(newDeptNotif[0].recipient_type).toBe('department');
    expect(newDeptNotif[0].recipient_email).toBe('mantenimiento@incidia.local');
    expect(repo.listNotifications(diego).filter((n) => n.incident_id === id && n.event === 'reassigned')).toHaveLength(0);
    expect(repo.listNotifications(lucia).filter((n) => n.incident_id === id && n.event === 'reassigned')).toHaveLength(0);

    // Ahora la acepta una persona del nuevo departamento
    advance();
    expect(() => repo.acceptIncident(user('Sara Molina'), id)).toThrow(/departamento destinatario/i);
    repo.acceptIncident(user('Raúl Ortega'), id);
    expect(repo.getIncidentDetail(id).incident.status).toBe(STATUS.IN_PROGRESS);
    expect(repo.getIncidentDetail(id).incident.assignee_id).toBe(user('Raúl Ortega'));
  });

  it('reasignar una incidencia pendiente de cierre la devuelve a Creada sin asignado ni resolución', () => {
    const { repo, advance, set } = makeRepo();
    const { user, dept, incident } = ids(repo);
    set(BASE);
    advance();
    const id = incident('INC-00014'); // Sistemas, pendiente de cierre, asignada a Diego
    repo.reassignIncident(user('Lucía Fernández'), id, dept('Personas'));
    const detail = repo.getIncidentDetail(id);
    expect(detail.incident.status).toBe(STATUS.CREATED);
    expect(detail.incident.assignee_id).toBeNull();
    expect(detail.incident.resolution_id).toBeNull();
    expect(detail.incident.pending_close_at).toBeNull();
    expect(detail.incident.closed_at).toBeNull();
  });

  it('solo el responsable puede cambiar la tipología, y notifica a originante, asignado y seguidores', () => {
    const { repo, advance, set } = makeRepo();
    const { user, typology, incident } = ids(repo);
    set(BASE);
    advance();
    const id = incident('INC-00003'); // Sistemas, asignada a Sara, seguidor Diego, originante Cristina
    const lucia = user('Lucía Fernández');
    const carlos = user('Carlos Ruiz');
    const sara = user('Sara Molina');
    expect(() => repo.changeTypology(carlos, id, typology('Acceso y permisos'))).toThrow(/responsable del departamento actual/i);
    expect(() => repo.changeTypology(lucia, id, typology('Acceso y permisos'))).toThrow(/ya tiene esa tipología/i);
    advance();
    repo.changeTypology(lucia, id, typology('Mantenimiento de instalaciones'));
    const detail = repo.getIncidentDetail(id);
    expect(detail.incident.typology_name).toBe('Mantenimiento de instalaciones');
    expect(detail.history.at(-1).type).toBe('typology_changed');
    for (const recipient of [user('Cristina León'), sara, user('Diego Romero')]) {
      expect(repo.listNotifications(recipient).some((n) => n.incident_id === id && n.event === 'typology_changed')).toBe(true);
    }
    expect(repo.listNotifications(lucia).filter((n) => n.incident_id === id && n.event === 'typology_changed')).toHaveLength(0);
  });
});

describe('notificaciones simuladas', () => {
  it('separa bandeja personal y buzón del departamento, y respeta permisos de lectura', () => {
    const { repo, advance, set } = makeRepo();
    const { user } = ids(repo);
    set(BASE);
    advance();
    const elena = user('Elena Vargas');
    const lucia = user('Lucía Fernández');
    const list = repo.listNotifications(elena);
    expect(list.some((n) => n.recipient_type === 'department' && n.recipient_email === 'direccion@incidia.local')).toBe(true);
    expect(list.some((n) => n.recipient_email === 'sistemas@incidia.local')).toBe(false);
    const unread = list.find((n) => !n.read_at);
    expect(unread).toBeTruthy();

    // Lucía no puede marcar como leída una notificación personal de Elena
    expect(() => repo.markNotificationRead(lucia, unread.id)).toThrow(/No tienes acceso/i);
    advance();
    repo.markNotificationRead(elena, unread.id);
    expect(repo.listNotifications(elena).find((n) => n.id === unread.id).read_at).not.toBeNull();
    advance();
    repo.markAllNotificationsRead(elena);
    expect(repo.listNotifications(elena).every((n) => n.read_at)).toBe(true);
    // Las de Lucía siguen teniendo no leídas
    expect(repo.listNotifications(lucia).some((n) => !n.read_at)).toBe(true);
  });
});

describe('extracción de datos', () => {
  it('está restringida a administradores y responsables de departamento', () => {
    const { repo, set } = makeRepo();
    const { user } = ids(repo);
    set(BASE);
    const from = new Date(new Date(BASE).getTime() - 90 * 86400000).toISOString();
    const to = new Date(new Date(BASE).getTime() + 86400000).toISOString();
    expect(() => repo.getReport(user('Diego Romero'), from, to)).toThrow(/restringida/i);
    expect(() => repo.getReport(user('Sara Molina'), from, to)).toThrow(/restringida/i);
    const managerReport = repo.getReport(user('Lucía Fernández'), from, to);
    const adminReport = repo.getReport(user('Elena Vargas'), from, to);
    expect(managerReport).toEqual(adminReport);
  });

  it('calcula totales, distribuciones y tiempos de resolución para el periodo', () => {
    const { repo, advance, set } = makeRepo();
    const { user, typology, dept, resolution, incident } = ids(repo);
    set(BASE);
    advance();
    const elena = user('Elena Vargas');
    const sara = user('Sara Molina');
    const id = repo.createIncident(elena, {
      title: 'Cerrada para informe',
      description: 'Se cerrará en 2 días',
      typologyId: typology('Avería informática'),
      departmentId: dept('Sistemas'),
    });
    advance();
    repo.acceptIncident(sara, id);
    advance(48 * 3600000); // 2 días después de crearla
    repo.submitResolution(sara, id, resolution('Avería informática', 'Resuelto por configuración'), 'Hecho');
    advance(3600000);
    repo.confirmClose(elena, id);

    const created = new Date(repo._get('SELECT created_at FROM incidents WHERE id = ?', [id]).created_at);
    const from = new Date(created.getTime() - 1000).toISOString();
    const to = new Date(created.getTime() + 1000).toISOString();
    const report = repo.getReport(elena, from, to);
    expect(report.totalCreated).toBe(1);
    expect(report.byTypology).toEqual([{ typology_id: typology('Avería informática'), typology_name: 'Avería informática', total: 1 }]);
    expect(report.byStatus.find((row) => row.status === STATUS.CLOSED).total).toBe(1);
    expect(report.byStatus.reduce((sum, row) => sum + row.total, 0)).toBe(1);
    expect(report.byResolution).toEqual([
      { resolution_id: resolution('Avería informática', 'Resuelto por configuración'), resolution_name: 'Resuelto por configuración', total: 1 },
    ]);
    expect(report.resolutionTime.closedCount).toBe(1);
    // 48 h + 1 h + 1 min entre creación y cierre
    expect(report.resolutionTime.averageHours).toBeCloseTo(49 + 1 / 60, 5);
    expect(report.resolutionTime.medianHours).toBeCloseTo(49 + 1 / 60, 5);
    expect(report.resolutionTime.minHours).toBeCloseTo(49 + 1 / 60, 5);
    expect(report.resolutionTime.maxHours).toBeCloseTo(49 + 1 / 60, 5);
    expect(report.exportedIds).toEqual([id]);

    // Un periodo sin incidencias devuelve todo a cero
    const empty = repo.getReport(elena, '2020-01-01T00:00:00.000Z', '2020-12-31T23:59:59.999Z');
    expect(empty.totalCreated).toBe(0);
    expect(empty.resolutionTime.closedCount).toBe(0);
    expect(empty.resolutionTime.averageHours).toBe(0);

    // Fechas inválidas o invertidas
    expect(() => repo.getReport(elena, to, from)).toThrow(/inicio no puede ser posterior/i);
    expect(() => repo.getReport(elena, 'no-es-fecha', to)).toThrow(/periodo/i);

    // Datos semilla + la incidencia nueva: 18 creadas en los últimos 90 días y 8 cerradas
    const allBase = repo.getReport(
      elena,
      new Date(new Date(BASE).getTime() - 90 * 86400000).toISOString(),
      new Date(new Date(BASE).getTime() + 86400000).toISOString(),
    );
    expect(allBase.totalCreated).toBe(18);
    expect(allBase.resolutionTime.closedCount).toBe(8);
    expect(allBase.byStatus.reduce((sum, row) => sum + row.total, 0)).toBe(18);
    expect(allBase.byResolution.reduce((sum, row) => sum + row.total, 0)).toBe(18);
    expect(incident('INC-00014')).toBeGreaterThan(0);
  });
});

describe('administración', () => {
  it('gestiona usuarios: solo administradores, correos únicos, responsables protegidos y bajas con salvaguardas', () => {
    const { repo, advance, set } = makeRepo();
    const { user, dept } = ids(repo);
    set(BASE);
    advance();
    const elena = user('Elena Vargas'); // administradora
    const lucia = user('Lucía Fernández'); // responsable de Sistemas
    const diego = user('Diego Romero'); // usuario con incidencias vivas asignadas
    const andres = repo.getState().users.find((u) => u.name === 'Andrés Gil');

    expect(() => repo.createUser(lucia, { name: 'X', email: 'x@incidia.local', departmentId: dept('Sistemas') })).toThrow(/administrador/i);
    expect(() => repo.createUser(elena, { name: 'Duplicado', email: 'LUCIA.FERNANDEZ@incidia.local', departmentId: dept('Sistemas') })).toThrow(/correo/i);
    expect(() => repo.createUser(elena, { name: 'Correo malo', email: 'no-es-correo', departmentId: dept('Sistemas') })).toThrow(/formato/i);

    const nuevoId = repo.createUser(elena, {
      name: 'Ana Martín',
      email: 'ana.martin@incidia.local',
      departmentId: dept('Sistemas'),
      isAdmin: false,
    });
    let nuevo = repo.getState().users.find((u) => u.id === nuevoId);
    expect(nuevo.name).toBe('Ana Martín');
    expect(nuevo.active).toBe(1);
    expect(nuevo.is_admin).toBe(0);

    advance();
    repo.updateUser(elena, nuevoId, {
      name: 'Ana Martín Ruiz',
      email: 'ana.ruiz@incidia.local',
      departmentId: dept('Personas'),
      isAdmin: true,
    });
    nuevo = repo.getState().users.find((u) => u.id === nuevoId);
    expect(nuevo.name).toBe('Ana Martín Ruiz');
    expect(nuevo.department_id).toBe(dept('Personas'));
    expect(nuevo.is_admin).toBe(1);

    // Un administrador no puede quitarse su propio rol
    expect(() => repo.updateUser(elena, elena, { name: 'Elena Vargas', email: 'elena.vargas@incidia.local', departmentId: dept('Dirección General'), isAdmin: false })).toThrow(/ti mismo/i);
    // Un responsable no puede cambiar de departamento sin reasignar antes el cargo
    expect(() => repo.updateUser(elena, lucia, { name: 'Lucía Fernández', email: 'lucia.fernandez@incidia.local', departmentId: dept('Personas'), isAdmin: false })).toThrow(/responsable del departamento/i);

    // Salvaguardas de desactivación
    expect(() => repo.setUserActive(elena, elena, false)).toThrow(/ti mismo|trabajando/i);
    expect(() => repo.setUserActive(elena, lucia, false)).toThrow(/responsable/i);
    expect(() => repo.setUserActive(elena, diego, false)).toThrow(/incidencias vivas/i);
    advance();
    repo.setUserActive(elena, andres.id, true);
    expect(repo.getState().users.find((u) => u.id === andres.id).active).toBe(1);
    advance();
    // Ana no tiene incidencias: se puede desactivar y ya no puede actuar
    repo.setUserActive(elena, nuevoId, false);
    expect(() => repo.createIncident(nuevoId, { title: 'x', description: 'y', typologyId: 1, departmentId: dept('Sistemas') })).toThrow(/desactivado/i);
  });

  it('gestiona departamentos con buzón obligatorio, responsable del propio departamento y borrado seguro', () => {
    const { repo, advance, set } = makeRepo();
    const { user, dept } = ids(repo);
    set(BASE);
    advance();
    const elena = user('Elena Vargas');
    const lucia = user('Lucía Fernández');
    const diego = user('Diego Romero');

    expect(() => repo.createDepartment(elena, { name: 'Sistemas', email: 'otro@incidia.local' })).toThrow(/ya existe/i);
    expect(() => repo.createDepartment(elena, { name: 'Calidad', email: 'sistemas@incidia.local' })).toThrow(/correo/i);
    expect(() => repo.createDepartment(elena, { name: 'Calidad', email: 'sin-arroba' })).toThrow(/formato/i);
    const calidad = repo.createDepartment(elena, { name: 'Calidad', email: 'calidad@incidia.local', description: 'Procesos' });
    // Para tener responsable primero hay que tener usuarios en el departamento
    const ana = repo.createUser(elena, { name: 'Ana Calidad', email: 'ana.calidad@incidia.local', departmentId: calidad });
    expect(() => repo.updateDepartment(elena, calidad, { name: 'Calidad', email: 'calidad@incidia.local', managerId: lucia })).toThrow(/pertenecer al propio departamento/i);
    advance();
    repo.updateDepartment(elena, calidad, { name: 'Calidad y Procesos', email: 'calidad@incidia.local', description: 'Procesos', managerId: ana });
    const actualizado = repo.getState().departments.find((d) => d.id === calidad);
    expect(actualizado.name).toBe('Calidad y Procesos');
    expect(actualizado.manager_id).toBe(ana);
    expect(actualizado.manager_name).toBe('Ana Calidad');

    // No se puede eliminar con usuarios o incidencias
    expect(() => repo.deleteDepartment(elena, calidad)).toThrow(/usuarios asignados/i);
    expect(() => repo.deleteDepartment(elena, dept('Sistemas'))).toThrow(/usuarios asignados/i);
    const vacio = repo.createDepartment(elena, { name: 'Temporal', email: 'temporal@incidia.local' });
    advance();
    repo.deleteDepartment(elena, vacio);
    expect(repo.getState().departments.some((d) => d.id === vacio)).toBe(false);
    expect(() => repo.createDepartment(lucia, { name: 'No autorizado', email: 'no@incidia.local' })).toThrow(/administrador/i);
  });

  it('gestiona tipologías y resoluciones con integridad referencial', () => {
    const { repo, advance, set } = makeRepo();
    const { user, typology } = ids(repo);
    set(BASE);
    advance();
    const elena = user('Elena Vargas');
    const diego = user('Diego Romero');

    expect(() => repo.createTypology(diego, { name: 'Otra' })).toThrow(/administrador/i);
    expect(() => repo.createTypology(elena, { name: 'avería informática' })).toThrow(/ya existe/i);
    const nueva = repo.createTypology(elena, { name: 'Sugerencias' });
    advance();
    repo.updateTypology(elena, nueva, { name: 'Mejoras' });
    expect(repo.getState().typologies.find((t) => t.id === nueva).name).toBe('Mejoras');
    expect(() => repo.updateTypology(elena, nueva, { name: 'Avería informática' })).toThrow(/ya existe/i);

    advance();
    const res1 = repo.createResolution(elena, nueva, { name: 'Implantada' });
    expect(() => repo.createResolution(elena, nueva, { name: 'implantada' })).toThrow(/ya existe/i);
    expect(() => repo.createResolution(elena, 99999, { name: 'X' })).toThrow(/tipología no existe/i);
    const res2 = repo.createResolution(elena, nueva, { name: 'Descartada' });
    advance();
    repo.updateResolution(elena, res1, { name: 'Mejora implantada' });
    advance();
    repo.deleteResolution(elena, res2);
    expect(repo.getState().resolutions.some((r) => r.id === res2)).toBe(false);

    // Tipología usada: no se renombra a otra existente, no se borra; resoluciones usadas no se borran
    const usada = typology('Avería informática');
    expect(() => repo.deleteTypology(elena, usada)).toThrow(/incidencias que la utilizan/i);
    const usadaRes = repo.getState().resolutions.find((r) => r.name === 'Resuelto por configuración' && r.typology_id === usada);
    expect(usadaRes.incident_count).toBeGreaterThan(0);
    expect(() => repo.deleteResolution(elena, usadaRes.id)).toThrow(/incidencias que la utilizan/i);

    // Tipología sin incidencias: se borra junto con sus resoluciones
    advance();
    repo.deleteTypology(elena, nueva);
    expect(repo.getState().typologies.some((t) => t.id === nueva)).toBe(false);
    expect(repo.getState().resolutions.some((r) => r.typology_id === nueva)).toBe(false);
  });
});
