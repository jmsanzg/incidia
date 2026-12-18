import { SCHEMA_SQL } from './schema.js';
import { seedDatabase } from './seed.js';
import {
  STATUS,
  STATUS_ORDER,
  STATUS_LABELS,
  MAX_FILE_BYTES,
  MAX_FILE_MB,
  MAX_FILES_PER_ACTION,
} from '../domain/constants.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fail(message) {
  throw new Error(message);
}

function cleanText(value, label, { required = true, max = 255 } = {}) {
  const text = String(value ?? '').trim();
  if (required && !text) fail(`${label} es obligatorio.`);
  if (text.length > max) fail(`${label} no puede superar ${max} caracteres.`);
  return text;
}

function cleanEmail(value) {
  const email = cleanText(value, 'El correo electrónico', { max: 150 }).toLowerCase();
  if (!EMAIL_RE.test(email)) fail('El correo electrónico no tiene un formato válido.');
  return email;
}

function cleanId(value, label) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) fail(`${label} no es válido.`);
  return id;
}

function preview(text, max = 140) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function normalizeAttachments(files) {
  if (!files || files.length === 0) return [];
  if (files.length > MAX_FILES_PER_ACTION) {
    fail(`Puedes adjuntar como máximo ${MAX_FILES_PER_ACTION} archivos por operación.`);
  }
  return files.map((file, index) => {
    const filename = cleanText(file?.name, `El nombre del archivo ${index + 1}`, { max: 180 });
    const data = file?.data;
    if (!(data instanceof Uint8Array)) fail(`El archivo «${filename}» no es válido.`);
    if (data.byteLength === 0) fail(`El archivo «${filename}» está vacío.`);
    if (data.byteLength > MAX_FILE_BYTES) {
      fail(`El archivo «${filename}» supera el máximo de ${MAX_FILE_MB} MB.`);
    }
    return {
      filename,
      mime: String(file?.type || 'application/octet-stream').slice(0, 120),
      size: data.byteLength,
      data,
    };
  });
}

export function createRepository({ SQL, bytes = null, now = () => new Date(), seed = true }) {
  const db = bytes ? new SQL.Database(bytes) : new SQL.Database();
  db.run(SCHEMA_SQL);
  if (bytes) db.run('PRAGMA foreign_keys = ON;');

  const baseNow = now;
  let clock = now;

  function all(sql, params = []) {
    const stmt = db.prepare(sql);
    try {
      stmt.bind(params);
      const rows = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      return rows;
    } finally {
      stmt.free();
    }
  }

  function get(sql, params = []) {
    return all(sql, params)[0] ?? null;
  }

  function run(sql, params = []) {
    db.run(sql, params);
    return db.getRowsModified();
  }

  function lastId() {
    return get('SELECT last_insert_rowid() AS id').id;
  }

  function tx(fn) {
    run('BEGIN');
    try {
      const result = fn();
      run('COMMIT');
      return result;
    } catch (error) {
      try {
        run('ROLLBACK');
      } catch {
        // Si la transacción ya no está activa, se propaga el error original.
      }
      throw error;
    }
  }

  const stamp = () => clock().toISOString();

  function requireActor(actorId) {
    const actor = get('SELECT * FROM users WHERE id = ?', [actorId]);
    if (!actor) fail('El usuario seleccionado no existe.');
    if (!actor.active) fail('El usuario seleccionado está desactivado y no puede realizar acciones.');
    return actor;
  }

  function requireAdmin(actorId) {
    const actor = requireActor(actorId);
    if (!actor.is_admin) fail('Solo un administrador puede realizar esta acción.');
    return actor;
  }

  function requireIncident(incidentId) {
    const incident = get('SELECT * FROM incidents WHERE id = ?', [incidentId]);
    if (!incident) fail('La incidencia no existe.');
    return incident;
  }

  function requireDepartment(departmentId) {
    const department = get('SELECT * FROM departments WHERE id = ?', [departmentId]);
    if (!department) fail('El departamento no existe.');
    return department;
  }

  function requireTypology(typologyId) {
    const typology = get('SELECT * FROM typologies WHERE id = ?', [typologyId]);
    if (!typology) fail('La tipología no existe.');
    return typology;
  }

  function isManagerOf(user, departmentId) {
    const department = get('SELECT manager_id FROM departments WHERE id = ?', [departmentId]);
    return Boolean(department && department.manager_id === user.id);
  }

  function requireManagerOf(user, incident) {
    if (!isManagerOf(user, incident.department_id)) {
      fail('Solo el responsable del departamento actual de la incidencia puede hacer esta acción.');
    }
  }

  function isReportsAllowed(user) {
    if (user.is_admin) return true;
    return Boolean(get('SELECT 1 AS ok FROM departments WHERE manager_id = ?', [user.id]));
  }

  function insertStatus(incidentId, status, actorId, at, note = '') {
    run(
      'INSERT INTO incident_status_history (incident_id, status, changed_by, changed_at, note) VALUES (?, ?, ?, ?, ?)',
      [incidentId, status, actorId, at, note],
    );
  }

  function insertHistory(incidentId, actorId, type, body, at, referenceId = null) {
    run(
      'INSERT INTO incident_history (incident_id, actor_id, type, body, reference_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [incidentId, actorId, type, body, referenceId, at],
    );
  }

  function insertAttachments(incidentId, commentId, actorId, files, at) {
    for (const file of files) {
      run(
        `INSERT INTO incident_attachments (incident_id, comment_id, uploaded_by, filename, mime_type, size, data, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [incidentId, commentId, actorId, file.filename, file.mime, file.size, file.data, at],
      );
    }
  }

  function addNotification({
    recipientType,
    recipientId,
    incidentId,
    actorId,
    event,
    title,
    body,
    at,
  }) {
    run(
      `INSERT INTO notifications (recipient_type, recipient_id, incident_id, actor_id, event, title, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [recipientType, recipientId, incidentId, actorId, event, title, body, at],
    );
  }

  function followUserIds(incidentId, excludeUserId) {
    return all(
      `SELECT f.user_id
       FROM incident_followers f
       JOIN users u ON u.id = f.user_id
       WHERE f.incident_id = ? AND f.user_id <> ? AND u.active = 1`,
      [incidentId, excludeUserId],
    ).map((row) => row.user_id);
  }

  function updateRecipients(incident, actorId) {
    const ids = new Set();
    if (incident.originator_id !== actorId) ids.add(incident.originator_id);
    if (incident.assignee_id && incident.assignee_id !== actorId) ids.add(incident.assignee_id);
    for (const id of followUserIds(incident.id, actorId)) ids.add(id);
    return [...ids];
  }

  function notifyUpdate(incident, actorId, event, title, body, at) {
    for (const userId of updateRecipients(incident, actorId)) {
      addNotification({
        recipientType: 'user',
        recipientId: userId,
        incidentId: incident.id,
        actorId,
        event,
        title,
        body,
        at,
      });
    }
  }

  function validateUniqueEmail(email, table, excludeId = null) {
    const row = excludeId
      ? get(`SELECT id FROM ${table} WHERE email = ? COLLATE NOCASE AND id <> ?`, [email, excludeId])
      : get(`SELECT id FROM ${table} WHERE email = ? COLLATE NOCASE`, [email]);
    if (row) fail('Ya existe otro registro con ese correo electrónico.');
  }

  const repo = {
    // ---------------------------------------------------------------------
    // Lectura
    // ---------------------------------------------------------------------
    exportBytes() {
      return db.export();
    },

    getState() {
      return {
        users: all(
          `SELECT u.*, d.name AS department_name
           FROM users u JOIN departments d ON d.id = u.department_id
           ORDER BY u.active DESC, u.name COLLATE NOCASE`,
        ),
        departments: all(
          `SELECT d.*, m.name AS manager_name, m.email AS manager_email,
                  (SELECT COUNT(*) FROM users u WHERE u.department_id = d.id AND u.active = 1) AS member_count,
                  (SELECT COUNT(*) FROM incidents i WHERE i.department_id = d.id AND i.status <> 'CLOSED') AS open_incidents
           FROM departments d
           LEFT JOIN users m ON m.id = d.manager_id
           ORDER BY d.name COLLATE NOCASE`,
        ),
        typologies: all(
          `SELECT t.*,
                  (SELECT COUNT(*) FROM resolutions r WHERE r.typology_id = t.id) AS resolution_count,
                  (SELECT COUNT(*) FROM incidents i WHERE i.typology_id = t.id) AS incident_count
           FROM typologies t
           ORDER BY t.name COLLATE NOCASE`,
        ),
        resolutions: all(
          `SELECT r.*,
                  (SELECT COUNT(*) FROM incidents i WHERE i.resolution_id = r.id) AS incident_count
           FROM resolutions r
           ORDER BY r.name COLLATE NOCASE`,
        ),
        incidents: all(
          `SELECT i.*, t.name AS typology_name, d.name AS department_name,
                  d.manager_id AS department_manager_id, dm.name AS department_manager_name,
                  o.name AS originator_name, a.name AS assignee_name,
                  r.name AS resolution_label,
                  (SELECT COUNT(*) FROM incident_followers f WHERE f.incident_id = i.id) AS followers_count,
                  (SELECT GROUP_CONCAT(f.user_id) FROM incident_followers f WHERE f.incident_id = i.id) AS follower_ids
           FROM incidents i
           JOIN typologies t ON t.id = i.typology_id
           JOIN departments d ON d.id = i.department_id
           LEFT JOIN users dm ON dm.id = d.manager_id
           JOIN users o ON o.id = i.originator_id
           LEFT JOIN users a ON a.id = i.assignee_id
           LEFT JOIN resolutions r ON r.id = i.resolution_id
           ORDER BY i.updated_at DESC, i.id DESC`,
        ),
      };
    },

    getIncidentDetail(incidentId) {
      const id = cleanId(incidentId, 'La incidencia');
      const incident = get(
        `SELECT i.*, t.name AS typology_name, d.name AS department_name, d.email AS department_email,
                d.manager_id AS department_manager_id, dm.name AS department_manager_name,
                dm.email AS department_manager_email,
                o.name AS originator_name, o.email AS originator_email,
                a.name AS assignee_name, a.email AS assignee_email,
                r.name AS resolution_label,
                (SELECT COUNT(*) FROM incident_followers f WHERE f.incident_id = i.id) AS followers_count
         FROM incidents i
         JOIN typologies t ON t.id = i.typology_id
         JOIN departments d ON d.id = i.department_id
         LEFT JOIN users dm ON dm.id = d.manager_id
         JOIN users o ON o.id = i.originator_id
         LEFT JOIN users a ON a.id = i.assignee_id
         LEFT JOIN resolutions r ON r.id = i.resolution_id
         WHERE i.id = ?`,
        [id],
      );
      if (!incident) fail('La incidencia no existe.');

      const comments = all(
        `SELECT c.*, u.name AS user_name, u.email AS user_email, u.active AS user_active
         FROM incident_comments c JOIN users u ON u.id = c.user_id
         WHERE c.incident_id = ? ORDER BY c.created_at, c.id`,
        [id],
      );
      const attachments = all(
        `SELECT a.id, a.incident_id, a.comment_id, a.uploaded_by, u.name AS uploaded_by_name,
                a.filename, a.mime_type, a.size, a.created_at
         FROM incident_attachments a JOIN users u ON u.id = a.uploaded_by
         WHERE a.incident_id = ? ORDER BY a.id`,
        [id],
      );
      const history = all(
        `SELECT h.*, u.name AS actor_name
         FROM incident_history h JOIN users u ON u.id = h.actor_id
         WHERE h.incident_id = ? ORDER BY h.created_at, h.id`,
        [id],
      );
      const statusHistory = all(
        `SELECT s.*, u.name AS changed_by_name
         FROM incident_status_history s JOIN users u ON u.id = s.changed_by
         WHERE s.incident_id = ? ORDER BY s.changed_at, s.id`,
        [id],
      );
      const followers = all(
        `SELECT f.incident_id, f.user_id, f.added_by, f.added_at,
                u.name AS user_name, u.email AS user_email, u.active AS user_active,
                a.name AS added_by_name
         FROM incident_followers f
         JOIN users u ON u.id = f.user_id
         JOIN users a ON a.id = f.added_by
         WHERE f.incident_id = ?
         ORDER BY f.added_at, f.user_id`,
        [id],
      );
      const resolutions = all(
        'SELECT id, typology_id, name FROM resolutions WHERE typology_id = ? ORDER BY name COLLATE NOCASE',
        [incident.typology_id],
      );

      return { incident, comments, attachments, history, statusHistory, followers, resolutions };
    },

    getAttachment(actorId, attachmentId) {
      requireActor(actorId);
      const attachment = get(
        `SELECT a.id, a.incident_id, a.filename, a.mime_type, a.size, a.data, a.uploaded_by, a.created_at
         FROM incident_attachments a WHERE a.id = ?`,
        [attachmentId],
      );
      if (!attachment) fail('El archivo adjunto no existe.');
      return attachment;
    },

    // ---------------------------------------------------------------------
    // Incidencias
    // ---------------------------------------------------------------------
    createIncident(actorId, payload) {
      const actor = requireActor(actorId);
      const title = cleanText(payload?.title, 'El título', { max: 160 });
      const description = cleanText(payload?.description, 'El texto explicativo', { max: 6000 });
      const typology = requireTypology(cleanId(payload?.typologyId, 'La tipología'));
      const department = requireDepartment(cleanId(payload?.departmentId, 'El departamento'));
      const files = normalizeAttachments(payload?.attachments);

      return tx(() => {
        const at = stamp();
        run(
          `INSERT INTO incidents (code, title, description, typology_id, department_id, originator_id, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ['PENDIENTE', title, description, typology.id, department.id, actor.id, STATUS.CREATED, at, at],
        );
        const id = lastId();
        const code = `INC-${String(id).padStart(5, '0')}`;
        run('UPDATE incidents SET code = ? WHERE id = ?', [code, id]);
        insertStatus(id, STATUS.CREATED, actor.id, at, 'Incidencia creada, pendiente de aceptación por el departamento.');
        insertHistory(id, actor.id, 'created', `Abrió la incidencia y la asignó al departamento ${department.name}.`, at);
        insertAttachments(id, null, actor.id, files, at);

        addNotification({
          recipientType: 'user',
          recipientId: actor.id,
          incidentId: id,
          actorId: actor.id,
          event: 'created',
          title: `Acuse de recibo · ${code}`,
          body: `Hemos recibido tu incidencia «${title}» y queda registrada en el departamento ${department.name}.`,
          at,
        });
        addNotification({
          recipientType: 'department',
          recipientId: department.id,
          incidentId: id,
          actorId: actor.id,
          event: 'created',
          title: `Nueva incidencia · ${code}`,
          body: `${actor.name} ha abierto la incidencia «${title}». Está pendiente de aceptación por el departamento.`,
          at,
        });
        return id;
      });
    },

    acceptIncident(actorId, incidentId) {
      const actor = requireActor(actorId);
      const incident = requireIncident(cleanId(incidentId, 'La incidencia'));
      if (incident.status !== STATUS.CREATED) {
        fail('Solo se pueden aceptar incidencias que están en estado Creada.');
      }
      if (actor.department_id !== incident.department_id) {
        fail('Solo un integrante del departamento destinatario puede aceptar la incidencia.');
      }

      return tx(() => {
        const at = stamp();
        run(
          `UPDATE incidents
           SET status = ?, assignee_id = ?, accepted_at = ?, updated_at = ?
           WHERE id = ?`,
          [STATUS.IN_PROGRESS, actor.id, at, at, incident.id],
        );
        insertStatus(incident.id, STATUS.IN_PROGRESS, actor.id, at, `${actor.name} acepta la incidencia.`);
        insertHistory(incident.id, actor.id, 'accepted', 'Aceptó la incidencia y pasa a gestionarla.', at);
        const updated = requireIncident(incident.id);
        notifyUpdate(
          updated,
          actor.id,
          'accepted',
          `Incidencia aceptada · ${updated.code}`,
          `${actor.name} ha aceptado «${updated.title}». La incidencia está En curso.`,
          at,
        );
        return updated;
      });
    },

    addComment(actorId, incidentId, body, files = []) {
      const actor = requireActor(actorId);
      const incident = requireIncident(cleanId(incidentId, 'La incidencia'));
      const text = String(body ?? '').trim();
      if (text.length > 6000) fail('El comentario no puede superar 6000 caracteres.');
      const attachments = normalizeAttachments(files);
      if (!text && attachments.length === 0) {
        fail('Escribe un comentario o adjunta al menos un archivo.');
      }

      return tx(() => {
        const at = stamp();
        run(
          'INSERT INTO incident_comments (incident_id, user_id, body, created_at) VALUES (?, ?, ?, ?)',
          [incident.id, actor.id, text, at],
        );
        const commentId = lastId();
        insertAttachments(incident.id, commentId, actor.id, attachments, at);
        run('UPDATE incidents SET updated_at = ? WHERE id = ?', [at, incident.id]);

        const bodyText = text
          ? `${actor.name} ha añadido información a «${incident.title}»: «${preview(text)}»`
          : `${actor.name} ha adjuntado ${attachments.length} archivo${attachments.length === 1 ? '' : 's'} a «${incident.title}».`;
        notifyUpdate(
          incident,
          actor.id,
          'comment',
          `Nueva información · ${incident.code}`,
          bodyText,
          at,
        );
        return commentId;
      });
    },

    addFollower(actorId, incidentId, userId) {
      const actor = requireActor(actorId);
      const incident = requireIncident(cleanId(incidentId, 'La incidencia'));
      const target = get('SELECT * FROM users WHERE id = ?', [cleanId(userId, 'El usuario')]);
      if (!target) fail('El usuario que quieres añadir no existe.');
      if (!target.active) fail('No se puede añadir como seguidor a un usuario desactivado.');
      const existing = get(
        'SELECT 1 AS ok FROM incident_followers WHERE incident_id = ? AND user_id = ?',
        [incident.id, target.id],
      );
      if (existing) fail(`${target.name} ya sigue esta incidencia.`);

      return tx(() => {
        const at = stamp();
        run(
          'INSERT INTO incident_followers (incident_id, user_id, added_by, added_at) VALUES (?, ?, ?, ?)',
          [incident.id, target.id, actor.id, at],
        );
        const body = actor.id === target.id
          ? 'Se añadió como seguidor.'
          : `Añadió a ${target.name} como seguidor.`;
        insertHistory(incident.id, actor.id, 'follower_added', body, at);
        return true;
      });
    },

    removeFollower(actorId, incidentId, userId) {
      const actor = requireActor(actorId);
      const incident = requireIncident(cleanId(incidentId, 'La incidencia'));
      const target = get('SELECT * FROM users WHERE id = ?', [cleanId(userId, 'El usuario')]);
      if (!target) fail('El usuario no existe.');
      const follower = get(
        'SELECT * FROM incident_followers WHERE incident_id = ? AND user_id = ?',
        [incident.id, target.id],
      );
      if (!follower) fail(`${target.name} no sigue esta incidencia.`);
      const canRemove =
        actor.id === target.id ||
        actor.id === follower.added_by ||
        actor.is_admin === 1 ||
        isManagerOf(actor, incident.department_id);
      if (!canRemove) {
        fail('Solo puedes dejar de seguir la incidencia, retirar a quien tú añadiste o pedírselo a un responsable.');
      }

      return tx(() => {
        const at = stamp();
        run('DELETE FROM incident_followers WHERE incident_id = ? AND user_id = ?', [incident.id, target.id]);
        const body = actor.id === target.id
          ? 'Dejó de seguir la incidencia.'
          : `Retiró a ${target.name} como seguidor.`;
        insertHistory(incident.id, actor.id, 'follower_removed', body, at);
        return true;
      });
    },

    submitResolution(actorId, incidentId, resolutionId, text) {
      const actor = requireActor(actorId);
      const incident = requireIncident(cleanId(incidentId, 'La incidencia'));
      if (incident.status !== STATUS.IN_PROGRESS) {
        fail('Solo se puede proponer una resolución para incidencias En curso.');
      }
      if (incident.assignee_id !== actor.id) {
        fail('Solo la persona asignada puede proponer la resolución.');
      }
      const resolution = get('SELECT * FROM resolutions WHERE id = ?', [cleanId(resolutionId, 'La resolución')]);
      if (!resolution || resolution.typology_id !== incident.typology_id) {
        fail('La resolución elegida no está disponible para la tipología actual de la incidencia.');
      }
      const explanation = cleanText(text, 'La explicación de la resolución', { max: 6000 });

      return tx(() => {
        const at = stamp();
        run(
          `UPDATE incidents
           SET status = ?, resolution_id = ?, resolution_text = ?, pending_close_at = ?, updated_at = ?
           WHERE id = ?`,
          [STATUS.PENDING_CLOSE, resolution.id, explanation, at, at, incident.id],
        );
        insertStatus(incident.id, STATUS.PENDING_CLOSE, actor.id, at, 'Resolución propuesta; pendiente de confirmación por el originante.');
        insertHistory(
          incident.id,
          actor.id,
          'resolution_proposed',
          `Propuso el cierre con la resolución «${resolution.name}»: ${explanation}`,
          at,
        );
        const originator = get('SELECT * FROM users WHERE id = ?', [incident.originator_id]);
        addNotification({
          recipientType: 'user',
          recipientId: originator.id,
          incidentId: incident.id,
          actorId: actor.id,
          event: 'close_requested',
          title: `Confirma el cierre · ${incident.code}`,
          body: `${actor.name} propone cerrar «${incident.title}» con la resolución «${resolution.name}». Revisa la explicación y confirma o rechaza el cierre.`,
          at,
        });
        return requireIncident(incident.id);
      });
    },

    confirmClose(actorId, incidentId) {
      const actor = requireActor(actorId);
      const incident = requireIncident(cleanId(incidentId, 'La incidencia'));
      if (incident.status !== STATUS.PENDING_CLOSE) {
        fail('La incidencia no está pendiente de confirmación de cierre.');
      }
      if (incident.originator_id !== actor.id) {
        fail('Solo la persona que abrió la incidencia puede confirmar el cierre.');
      }

      return tx(() => {
        const at = stamp();
        run(
          'UPDATE incidents SET status = ?, closed_at = ?, updated_at = ? WHERE id = ?',
          [STATUS.CLOSED, at, at, incident.id],
        );
        insertStatus(incident.id, STATUS.CLOSED, actor.id, at, 'Cierre confirmado por el originante.');
        insertHistory(incident.id, actor.id, 'closed', 'Confirmó el cierre de la incidencia.', at);
        const updated = requireIncident(incident.id);
        notifyUpdate(
          updated,
          actor.id,
          'closed',
          `Incidencia cerrada · ${updated.code}`,
          `${actor.name} ha confirmado el cierre de «${updated.title}».`,
          at,
        );
        return updated;
      });
    },

    rejectClose(actorId, incidentId, reason) {
      const actor = requireActor(actorId);
      const incident = requireIncident(cleanId(incidentId, 'La incidencia'));
      if (incident.status !== STATUS.PENDING_CLOSE) {
        fail('La incidencia no está pendiente de confirmación de cierre.');
      }
      if (incident.originator_id !== actor.id) {
        fail('Solo la persona que abrió la incidencia puede rechazar el cierre.');
      }
      const motive = cleanText(reason, 'El motivo del rechazo', { max: 3000 });
      const resolution = incident.resolution_id
        ? get('SELECT name FROM resolutions WHERE id = ?', [incident.resolution_id])
        : null;
      const assignee = incident.assignee_id
        ? get('SELECT name FROM users WHERE id = ?', [incident.assignee_id])
        : null;

      return tx(() => {
        const at = stamp();
        run(
          `UPDATE incidents
           SET status = ?, resolution_id = NULL, resolution_text = NULL, pending_close_at = NULL, updated_at = ?
           WHERE id = ?`,
          [STATUS.IN_PROGRESS, at, incident.id],
        );
        insertStatus(incident.id, STATUS.IN_PROGRESS, actor.id, at, `Cierre rechazado: ${motive}`);
        insertHistory(
          incident.id,
          actor.id,
          'close_rejected',
          `Rechazó el cierre${resolution ? ` con la resolución «${resolution.name}»` : ''}. Motivo: ${motive}`,
          at,
        );

        const department = requireDepartment(incident.department_id);
        let managerNotified = false;
        if (department.manager_id) {
          // Si el responsable es también el asignado, recibe igualmente el aviso como responsable.
          addNotification({
            recipientType: 'user',
            recipientId: department.manager_id,
            incidentId: incident.id,
            actorId: actor.id,
            event: 'close_rejected',
            title: `Cierre rechazado · ${incident.code}`,
            body: `${actor.name} no ha aceptado el cierre de «${incident.title}». Motivo: ${preview(motive, 220)}. La incidencia vuelve a estar En curso${assignee ? ` y sigue asignada a ${assignee.name}` : ''}.`,
            at,
          });
          managerNotified = true;
        }
        return { managerNotified, departmentName: department.name };
      });
    },

    reassignIncident(actorId, incidentId, newDepartmentId) {
      const actor = requireActor(actorId);
      const incident = requireIncident(cleanId(incidentId, 'La incidencia'));
      if (incident.status === STATUS.CLOSED) fail('No se puede reasignar una incidencia cerrada.');
      requireManagerOf(actor, incident);
      const newDepartment = requireDepartment(cleanId(newDepartmentId, 'El departamento de destino'));
      if (newDepartment.id === incident.department_id) {
        fail('La incidencia ya pertenece a ese departamento.');
      }
      const oldDepartment = requireDepartment(incident.department_id);

      return tx(() => {
        const at = stamp();
        const resetStatus = incident.status !== STATUS.CREATED;
        run(
          `UPDATE incidents
           SET department_id = ?, assignee_id = NULL, status = ?, accepted_at = NULL,
               resolution_id = NULL, resolution_text = NULL, pending_close_at = NULL, updated_at = ?
           WHERE id = ?`,
          [newDepartment.id, STATUS.CREATED, at, incident.id],
        );
        if (resetStatus) {
          insertStatus(
            incident.id,
            STATUS.CREATED,
            actor.id,
            at,
            `Reasignada desde ${oldDepartment.name} a ${newDepartment.name}; pendiente de nueva aceptación.`,
          );
        }
        insertHistory(
          incident.id,
          actor.id,
          'reassigned',
          `Reasignó la incidencia del departamento ${oldDepartment.name} al departamento ${newDepartment.name}.`,
          at,
        );

        addNotification({
          recipientType: 'user',
          recipientId: incident.originator_id,
          incidentId: incident.id,
          actorId: actor.id,
          event: 'reassigned',
          title: `Incidencia reasignada · ${incident.code}`,
          body: `${actor.name} ha reasignado «${incident.title}» al departamento ${newDepartment.name}. Queda pendiente de aceptación por ese departamento.`,
          at,
        });
        addNotification({
          recipientType: 'department',
          recipientId: newDepartment.id,
          incidentId: incident.id,
          actorId: actor.id,
          event: 'reassigned',
          title: `Incidencia reasignada a vuestro departamento · ${incident.code}`,
          body: `${actor.name} ha reasignado «${incident.title}» desde ${oldDepartment.name}. Al no tener asignado, una persona del departamento debe aceptarla para empezar a gestionarla.`,
          at,
        });
        return requireIncident(incident.id);
      });
    },

    changeTypology(actorId, incidentId, newTypologyId) {
      const actor = requireActor(actorId);
      const incident = requireIncident(cleanId(incidentId, 'La incidencia'));
      if (incident.status === STATUS.CLOSED) fail('No se puede cambiar la tipología de una incidencia cerrada.');
      if (incident.status === STATUS.PENDING_CLOSE) {
        fail('No se puede cambiar la tipología mientras hay una propuesta de cierre pendiente de confirmación.');
      }
      requireManagerOf(actor, incident);
      const typology = requireTypology(cleanId(newTypologyId, 'La nueva tipología'));
      if (typology.id === incident.typology_id) fail('La incidencia ya tiene esa tipología.');
      const oldTypology = requireTypology(incident.typology_id);

      return tx(() => {
        const at = stamp();
        run('UPDATE incidents SET typology_id = ?, updated_at = ? WHERE id = ?', [typology.id, at, incident.id]);
        insertHistory(
          incident.id,
          actor.id,
          'typology_changed',
          `Cambió la tipología de «${oldTypology.name}» a «${typology.name}».`,
          at,
        );
        const updated = requireIncident(incident.id);
        notifyUpdate(
          updated,
          actor.id,
          'typology_changed',
          `Tipología actualizada · ${updated.code}`,
          `${actor.name} ha cambiado la tipología de «${updated.title}» a «${typology.name}».`,
          at,
        );
        return updated;
      });
    },

    // ---------------------------------------------------------------------
    // Notificaciones simuladas
    // ---------------------------------------------------------------------
    listNotifications(actorId) {
      const actor = requireActor(actorId);
      return all(
        `SELECT n.*, i.code AS incident_code, i.title AS incident_title,
                i.status AS incident_status, u.name AS actor_name,
                CASE
                  WHEN n.recipient_type = 'user' THEN ru.name
                  ELSE rd.name
                END AS recipient_name,
                CASE
                  WHEN n.recipient_type = 'user' THEN ru.email
                  ELSE rd.email
                END AS recipient_email
         FROM notifications n
         JOIN incidents i ON i.id = n.incident_id
         JOIN users u ON u.id = n.actor_id
         LEFT JOIN users ru ON n.recipient_type = 'user' AND ru.id = n.recipient_id
         LEFT JOIN departments rd ON n.recipient_type = 'department' AND rd.id = n.recipient_id
         WHERE (n.recipient_type = 'user' AND n.recipient_id = ?)
            OR (n.recipient_type = 'department' AND n.recipient_id = ?)
         ORDER BY n.created_at DESC, n.id DESC`,
        [actor.id, actor.department_id],
      );
    },

    markNotificationRead(actorId, notificationId) {
      const actor = requireActor(actorId);
      const notification = get('SELECT * FROM notifications WHERE id = ?', [notificationId]);
      if (!notification) fail('La notificación no existe.');
      const allowed =
        (notification.recipient_type === 'user' && notification.recipient_id === actor.id) ||
        (notification.recipient_type === 'department' && notification.recipient_id === actor.department_id);
      if (!allowed) fail('No tienes acceso a esta notificación.');
      if (!notification.read_at) {
        run('UPDATE notifications SET read_at = ? WHERE id = ?', [stamp(), notification.id]);
      }
      return true;
    },

    markAllNotificationsRead(actorId) {
      const actor = requireActor(actorId);
      const at = stamp();
      run(
        `UPDATE notifications SET read_at = ?
         WHERE read_at IS NULL
           AND ((recipient_type = 'user' AND recipient_id = ?)
             OR (recipient_type = 'department' AND recipient_id = ?))`,
        [at, actor.id, actor.department_id],
      );
      return true;
    },

    // ---------------------------------------------------------------------
    // Extracción de datos (restringida a administradores y responsables)
    // ---------------------------------------------------------------------
    getReport(actorId, fromIso, toIso) {
      const actor = requireActor(actorId);
      if (!isReportsAllowed(actor)) {
        fail('La extracción de datos está restringida a administradores y responsables de departamento.');
      }
      const from = new Date(fromIso);
      const to = new Date(toIso);
      if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) fail('El periodo indicado no es válido.');
      if (from.getTime() > to.getTime()) fail('La fecha de inicio no puede ser posterior a la fecha de fin.');
      const fromValue = from.toISOString();
      const toValue = to.toISOString();

      const created = all(
        'SELECT * FROM incidents WHERE created_at >= ? AND created_at <= ? ORDER BY created_at',
        [fromValue, toValue],
      );
      const incidentIds = new Set(created.map((row) => row.id));

      const byTypology = all(
        `SELECT t.id AS typology_id, t.name AS typology_name, COUNT(i.id) AS total
         FROM incidents i JOIN typologies t ON t.id = i.typology_id
         WHERE i.created_at >= ? AND i.created_at <= ?
         GROUP BY t.id, t.name
         ORDER BY total DESC, t.name COLLATE NOCASE`,
        [fromValue, toValue],
      );

      const statusRows = all(
        `SELECT status, COUNT(*) AS total
         FROM incidents
         WHERE created_at >= ? AND created_at <= ?
         GROUP BY status`,
        [fromValue, toValue],
      );
      const statusMap = Object.fromEntries(statusRows.map((row) => [row.status, row.total]));
      const byStatus = STATUS_ORDER.map((status) => ({
        status,
        label: STATUS_LABELS[status],
        total: statusMap[status] ?? 0,
      }));

      const byResolution = all(
        `SELECT COALESCE(r.id, 0) AS resolution_id,
                COALESCE(r.name, 'Sin resolución asignada') AS resolution_name,
                COUNT(i.id) AS total
         FROM incidents i
         LEFT JOIN resolutions r ON r.id = i.resolution_id
         WHERE i.created_at >= ? AND i.created_at <= ?
         GROUP BY COALESCE(r.id, 0), COALESCE(r.name, 'Sin resolución asignada')
         ORDER BY total DESC, resolution_name COLLATE NOCASE`,
        [fromValue, toValue],
      );

      const closed = all(
        `SELECT i.id, i.code, i.title, i.created_at, i.closed_at,
                d.name AS department_name, t.name AS typology_name, r.name AS resolution_name
         FROM incidents i
         JOIN departments d ON d.id = i.department_id
         JOIN typologies t ON t.id = i.typology_id
         LEFT JOIN resolutions r ON r.id = i.resolution_id
         WHERE i.created_at >= ? AND i.created_at <= ?
           AND i.status = 'CLOSED' AND i.closed_at IS NOT NULL
         ORDER BY i.closed_at`,
        [fromValue, toValue],
      ).map((row) => ({
        ...row,
        hours: Math.max(0, (new Date(row.closed_at).getTime() - new Date(row.created_at).getTime()) / 3600000),
      }));

      const durations = closed.map((row) => row.hours).sort((a, b) => a - b);
      const totalDuration = durations.reduce((sum, value) => sum + value, 0);
      const middle = Math.floor(durations.length / 2);
      const median = durations.length === 0
        ? 0
        : durations.length % 2 === 1
          ? durations[middle]
          : (durations[middle - 1] + durations[middle]) / 2;

      return {
        from: fromValue,
        to: toValue,
        totalCreated: created.length,
        byTypology: byTypology.map((row) => ({ ...row, total: Number(row.total) })),
        byStatus: byStatus.map((row) => ({ ...row, total: Number(row.total) })),
        byResolution: byResolution.map((row) => ({ ...row, total: Number(row.total) })),
        resolutionTime: {
          closedCount: closed.length,
          averageHours: closed.length ? totalDuration / closed.length : 0,
          medianHours: median,
          minHours: durations.length ? durations[0] : 0,
          maxHours: durations.length ? durations[durations.length - 1] : 0,
          incidents: closed,
        },
        exportedIds: [...incidentIds],
      };
    },

    // ---------------------------------------------------------------------
    // Administración: usuarios
    // ---------------------------------------------------------------------
    createUser(actorId, payload) {
      requireAdmin(actorId);
      const name = cleanText(payload?.name, 'El nombre', { max: 120 });
      const email = cleanEmail(payload?.email);
      const department = requireDepartment(cleanId(payload?.departmentId, 'El departamento'));
      validateUniqueEmail(email, 'users');
      return tx(() => {
        const at = stamp();
        run(
          'INSERT INTO users (name, email, department_id, is_admin, active, created_at) VALUES (?, ?, ?, ?, 1, ?)',
          [name, email, department.id, payload?.isAdmin ? 1 : 0, at],
        );
        return lastId();
      });
    },

    updateUser(actorId, userId, payload) {
      const actor = requireAdmin(actorId);
      const user = get('SELECT * FROM users WHERE id = ?', [cleanId(userId, 'El usuario')]);
      if (!user) fail('El usuario no existe.');
      const name = cleanText(payload?.name, 'El nombre', { max: 120 });
      const email = cleanEmail(payload?.email);
      const department = requireDepartment(cleanId(payload?.departmentId, 'El departamento'));
      const isAdmin = payload?.isAdmin ? 1 : 0;
      validateUniqueEmail(email, 'users', user.id);
      if (user.id === actor.id && !isAdmin) fail('No puedes quitarte a ti mismo el rol de administrador.');
      if (user.department_id !== department.id) {
        const managed = get('SELECT name FROM departments WHERE manager_id = ?', [user.id]);
        if (managed) {
          fail(`Es responsable del departamento ${managed.name}. Asigna otro responsable antes de cambiarle de departamento.`);
        }
      }
      run(
        'UPDATE users SET name = ?, email = ?, department_id = ?, is_admin = ? WHERE id = ?',
        [name, email, department.id, isAdmin, user.id],
      );
      return user.id;
    },

    setUserActive(actorId, userId, active) {
      const actor = requireAdmin(actorId);
      const user = get('SELECT * FROM users WHERE id = ?', [cleanId(userId, 'El usuario')]);
      if (!user) fail('El usuario no existe.');
      const nextActive = active ? 1 : 0;
      if (!nextActive) {
        if (user.id === actor.id) fail('No puedes desactivar al usuario con el que estás trabajando.');
        const managed = get('SELECT name FROM departments WHERE manager_id = ?', [user.id]);
        if (managed) fail(`Es responsable del departamento ${managed.name}. Asigna otro responsable antes de desactivarlo.`);
        const live = get(
          `SELECT COUNT(*) AS total FROM incidents
           WHERE status <> 'CLOSED' AND (originator_id = ? OR assignee_id = ?)`,
          [user.id, user.id],
        );
        if (Number(live.total) > 0) {
          fail('Tiene incidencias vivas como originante o asignado. Ciérralas o reasígnalas antes de desactivarlo.');
        }
      }
      run('UPDATE users SET active = ? WHERE id = ?', [nextActive, user.id]);
      return user.id;
    },

    // ---------------------------------------------------------------------
    // Administración: departamentos
    // ---------------------------------------------------------------------
    createDepartment(actorId, payload) {
      requireAdmin(actorId);
      const name = cleanText(payload?.name, 'El nombre del departamento', { max: 100 });
      const email = cleanEmail(payload?.email);
      const description = cleanText(payload?.description, 'La descripción', { required: false, max: 300 });
      if (get('SELECT id FROM departments WHERE name = ? COLLATE NOCASE', [name])) {
        fail('Ya existe un departamento con ese nombre.');
      }
      validateUniqueEmail(email, 'departments');
      return tx(() => {
        const at = stamp();
        run(
          'INSERT INTO departments (name, email, description, manager_id, created_at) VALUES (?, ?, ?, NULL, ?)',
          [name, email, description, at],
        );
        return lastId();
      });
    },

    updateDepartment(actorId, departmentId, payload) {
      requireAdmin(actorId);
      const department = requireDepartment(cleanId(departmentId, 'El departamento'));
      const name = cleanText(payload?.name, 'El nombre del departamento', { max: 100 });
      const email = cleanEmail(payload?.email);
      const description = cleanText(payload?.description, 'La descripción', { required: false, max: 300 });
      if (get('SELECT id FROM departments WHERE name = ? COLLATE NOCASE AND id <> ?', [name, department.id])) {
        fail('Ya existe un departamento con ese nombre.');
      }
      validateUniqueEmail(email, 'departments', department.id);

      let managerId = null;
      if (payload?.managerId !== null && payload?.managerId !== undefined && payload?.managerId !== '') {
        managerId = cleanId(payload.managerId, 'El responsable');
        const manager = get('SELECT * FROM users WHERE id = ?', [managerId]);
        if (!manager || !manager.active) fail('El responsable debe ser un usuario activo.');
        if (manager.department_id !== department.id) {
          fail('El responsable debe pertenecer al propio departamento. Asigna primero a la persona a este departamento.');
        }
      }
      run(
        'UPDATE departments SET name = ?, email = ?, description = ?, manager_id = ? WHERE id = ?',
        [name, email, description, managerId, department.id],
      );
      return department.id;
    },

    deleteDepartment(actorId, departmentId) {
      requireAdmin(actorId);
      const department = requireDepartment(cleanId(departmentId, 'El departamento'));
      const users = get('SELECT COUNT(*) AS total FROM users WHERE department_id = ?', [department.id]);
      if (Number(users.total) > 0) {
        fail('No se puede eliminar el departamento porque tiene usuarios asignados. Muévelos o desactívalos primero.');
      }
      const incidents = get('SELECT COUNT(*) AS total FROM incidents WHERE department_id = ?', [department.id]);
      if (Number(incidents.total) > 0) {
        fail('No se puede eliminar el departamento porque tiene incidencias asociadas.');
      }
      run('DELETE FROM departments WHERE id = ?', [department.id]);
      return true;
    },

    // ---------------------------------------------------------------------
    // Administración: tipologías y resoluciones
    // ---------------------------------------------------------------------
    createTypology(actorId, payload) {
      requireAdmin(actorId);
      const name = cleanText(payload?.name, 'El nombre de la tipología', { max: 100 });
      if (get('SELECT id FROM typologies WHERE name = ? COLLATE NOCASE', [name])) {
        fail('Ya existe una tipología con ese nombre.');
      }
      const at = stamp();
      run('INSERT INTO typologies (name, created_at) VALUES (?, ?)', [name, at]);
      return lastId();
    },

    updateTypology(actorId, typologyId, payload) {
      requireAdmin(actorId);
      const typology = requireTypology(cleanId(typologyId, 'La tipología'));
      const name = cleanText(payload?.name, 'El nombre de la tipología', { max: 100 });
      if (get('SELECT id FROM typologies WHERE name = ? COLLATE NOCASE AND id <> ?', [name, typology.id])) {
        fail('Ya existe una tipología con ese nombre.');
      }
      run('UPDATE typologies SET name = ? WHERE id = ?', [name, typology.id]);
      return typology.id;
    },

    deleteTypology(actorId, typologyId) {
      requireAdmin(actorId);
      const typology = requireTypology(cleanId(typologyId, 'La tipología'));
      const used = get('SELECT COUNT(*) AS total FROM incidents WHERE typology_id = ?', [typology.id]);
      if (Number(used.total) > 0) {
        fail('No se puede eliminar la tipología porque hay incidencias que la utilizan.');
      }
      run('DELETE FROM resolutions WHERE typology_id = ?', [typology.id]);
      run('DELETE FROM typologies WHERE id = ?', [typology.id]);
      return true;
    },

    createResolution(actorId, typologyId, payload) {
      requireAdmin(actorId);
      const typology = requireTypology(cleanId(typologyId, 'La tipología'));
      const name = cleanText(payload?.name, 'El nombre de la resolución', { max: 120 });
      if (get('SELECT id FROM resolutions WHERE typology_id = ? AND name = ? COLLATE NOCASE', [typology.id, name])) {
        fail('Esa resolución ya existe para la tipología seleccionada.');
      }
      const at = stamp();
      run('INSERT INTO resolutions (typology_id, name, created_at) VALUES (?, ?, ?)', [typology.id, name, at]);
      return lastId();
    },

    updateResolution(actorId, resolutionId, payload) {
      requireAdmin(actorId);
      const resolution = get('SELECT * FROM resolutions WHERE id = ?', [cleanId(resolutionId, 'La resolución')]);
      if (!resolution) fail('La resolución no existe.');
      const name = cleanText(payload?.name, 'El nombre de la resolución', { max: 120 });
      if (get(
        'SELECT id FROM resolutions WHERE typology_id = ? AND name = ? COLLATE NOCASE AND id <> ?',
        [resolution.typology_id, name, resolution.id],
      )) {
        fail('Esa resolución ya existe para la tipología seleccionada.');
      }
      run('UPDATE resolutions SET name = ? WHERE id = ?', [name, resolution.id]);
      return resolution.id;
    },

    deleteResolution(actorId, resolutionId) {
      requireAdmin(actorId);
      const resolution = get('SELECT * FROM resolutions WHERE id = ?', [cleanId(resolutionId, 'La resolución')]);
      if (!resolution) fail('La resolución no existe.');
      const used = get('SELECT COUNT(*) AS total FROM incidents WHERE resolution_id = ?', [resolution.id]);
      if (Number(used.total) > 0) {
        fail('No se puede eliminar la resolución porque hay incidencias que la utilizan.');
      }
      run('DELETE FROM resolutions WHERE id = ?', [resolution.id]);
      return true;
    },
  };

  if (!bytes && seed) {
    seedDatabase(repo, {
      db,
      run,
      all,
      get,
      baseNow: baseNow(),
      setClock: (fn) => {
        clock = fn;
      },
    });
    clock = baseNow;
  }

  // Acceso de solo lectura para pruebas y utilidades de depuración.
  repo._all = (sql, params = []) => all(sql, params);
  repo._get = (sql, params = []) => get(sql, params);
  repo._setClock = (fn) => {
    clock = fn;
  };

  return repo;
}
