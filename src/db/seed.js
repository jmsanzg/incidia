/**
 * Datos de demostración. Los datos maestros se insertan directamente y las
 * incidencias se crean con las mismas operaciones de dominio que usa la app,
 * de modo que estados, histórico y notificaciones son coherentes.
 */
export function seedDatabase(repo, { run, get, baseNow, setClock }) {
  const encoder = new TextEncoder();
  const bytes = (text) => encoder.encode(text);
  const masterAt = new Date(baseNow.getTime() - 120 * 86400000).toISOString();

  // --- Departamentos -------------------------------------------------------
  const departments = [
    ['Dirección General', 'direccion@incidia.local', 'Dirección, coordinación y mejora continua.'],
    ['Sistemas', 'sistemas@incidia.local', 'Soporte técnico, aplicaciones e infraestructura.'],
    ['Mantenimiento', 'mantenimiento@incidia.local', 'Instalaciones, equipos y servicio técnico.'],
    ['Personas', 'personas@incidia.local', 'Selección, formación y relaciones laborales.'],
    ['Administración y Finanzas', 'administracion@incidia.local', 'Contabilidad, compras y facturación.'],
  ];
  for (const [name, email, description] of departments) {
    run(
      'INSERT INTO departments (name, email, description, created_at) VALUES (?, ?, ?, ?)',
      [name, email, description, masterAt],
    );
  }

  // --- Usuarios ------------------------------------------------------------
  const users = [
    ['Elena Vargas', 'elena.vargas@incidia.local', 'Dirección General', 1, 1],
    ['Sergio Nieto', 'sergio.nieto@incidia.local', 'Dirección General', 0, 1],
    ['Lucía Fernández', 'lucia.fernandez@incidia.local', 'Sistemas', 0, 1],
    ['Diego Romero', 'diego.romero@incidia.local', 'Sistemas', 0, 1],
    ['Sara Molina', 'sara.molina@incidia.local', 'Sistemas', 0, 1],
    ['Iván Torres', 'ivan.torres@incidia.local', 'Sistemas', 0, 1],
    ['Carlos Ruiz', 'carlos.ruiz@incidia.local', 'Mantenimiento', 0, 1],
    ['Raúl Ortega', 'raul.ortega@incidia.local', 'Mantenimiento', 0, 1],
    ['Beatriz Campos', 'beatriz.campos@incidia.local', 'Mantenimiento', 0, 1],
    ['Marta Gómez', 'marta.gomez@incidia.local', 'Personas', 0, 1],
    ['Nuria Sanz', 'nuria.sanz@incidia.local', 'Personas', 0, 1],
    ['Pablo Herrera', 'pablo.herrera@incidia.local', 'Personas', 0, 1],
    ['Javier Morales', 'javier.morales@incidia.local', 'Administración y Finanzas', 0, 1],
    ['Cristina León', 'cristina.leon@incidia.local', 'Administración y Finanzas', 0, 1],
    ['Andrés Gil', 'andres.gil@incidia.local', 'Administración y Finanzas', 0, 0],
  ];
  for (const [name, email, departmentName, isAdmin, active] of users) {
    const department = get('SELECT id FROM departments WHERE name = ?', [departmentName]);
    run(
      'INSERT INTO users (name, email, department_id, is_admin, active, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [name, email, department.id, isAdmin, active, masterAt],
    );
  }

  const userId = (name) => get('SELECT id FROM users WHERE name = ?', [name]).id;
  const deptId = (name) => get('SELECT id FROM departments WHERE name = ?', [name]).id;
  const managers = [
    ['Dirección General', 'Elena Vargas'],
    ['Sistemas', 'Lucía Fernández'],
    ['Mantenimiento', 'Carlos Ruiz'],
    ['Personas', 'Marta Gómez'],
    ['Administración y Finanzas', 'Javier Morales'],
  ];
  for (const [departmentName, managerName] of managers) {
    run('UPDATE departments SET manager_id = ? WHERE id = ?', [userId(managerName), deptId(departmentName)]);
  }

  const [
    elena, sergio, lucia, diego, sara, ivan, carlos, raul, beatriz,
    marta, nuria, pablo, javier, cristina,
  ] = [
    'Elena Vargas', 'Sergio Nieto', 'Lucía Fernández', 'Diego Romero', 'Sara Molina', 'Iván Torres',
    'Carlos Ruiz', 'Raúl Ortega', 'Beatriz Campos', 'Marta Gómez', 'Nuria Sanz', 'Pablo Herrera',
    'Javier Morales', 'Cristina León',
  ].map(userId);

  // --- Tipologías y resoluciones ------------------------------------------
  const typologies = [
    ['Avería informática', [
      'Resuelto por configuración', 'Reemplazo de equipo', 'Escalado a proveedor', 'No reproducible', 'Duplicado',
    ]],
    ['Acceso y permisos', [
      'Permisos concedidos', 'Solicitud rechazada', 'Alta o baja de usuario', 'Restablecimiento de contraseña',
    ]],
    ['Mantenimiento de instalaciones', [
      'Reparación realizada', 'Pendiente de recambio', 'Trabajo programado', 'Fuera de alcance',
    ]],
    ['Solicitud de material o compra', [
      'Material entregado', 'Pedido realizado', 'Solicitud denegada', 'Presupuesto no aprobado',
    ]],
    ['Gestión de personal', [
      'Resuelto por Personas', 'Derivado a asesoría', 'Información facilitada', 'No procede',
    ]],
    ['Reclamación de cliente', [
      'Resuelto y comunicado al cliente', 'Devolución realizada', 'Compensación aplicada', 'Reclamación no procedente',
    ]],
    ['Seguridad y prevención', [
      'Riesgo corregido', 'Formación realizada', 'Equipo de protección entregado', 'Sin riesgo apreciado',
    ]],
  ];
  for (const [name, resolutions] of typologies) {
    run('INSERT INTO typologies (name, created_at) VALUES (?, ?)', [name, masterAt]);
    const typologyId = get('SELECT id FROM typologies WHERE name = ?', [name]).id;
    for (const resolution of resolutions) {
      run(
        'INSERT INTO resolutions (typology_id, name, created_at) VALUES (?, ?, ?)',
        [typologyId, resolution, masterAt],
      );
    }
  }
  const typoId = (name) => get('SELECT id FROM typologies WHERE name = ?', [name]).id;
  const resId = (typologyName, resolutionName) =>
    get(
      `SELECT r.id FROM resolutions r JOIN typologies t ON t.id = r.typology_id
       WHERE t.name = ? AND r.name = ?`,
      [typologyName, resolutionName],
    ).id;

  const T_AVERIA = typoId('Avería informática');
  const T_ACCESO = typoId('Acceso y permisos');
  const T_MANTENIMIENTO = typoId('Mantenimiento de instalaciones');
  const T_MATERIAL = typoId('Solicitud de material o compra');
  const T_PERSONAL = typoId('Gestión de personal');
  const T_RECLAMACION = typoId('Reclamación de cliente');
  const T_SEGURIDAD = typoId('Seguridad y prevención');

  const D_DIRECCION = deptId('Dirección General');
  const D_SISTEMAS = deptId('Sistemas');
  const D_MANTENIMIENTO = deptId('Mantenimiento');
  const D_PERSONAS = deptId('Personas');
  const D_ADMIN = deptId('Administración y Finanzas');

  let clockDate = new Date(baseNow);
  setClock(() => clockDate);
  const go = (daysAgo, hoursAgo = 0, minutesAgo = 0) => {
    clockDate = new Date(baseNow.getTime() - ((daysAgo * 24 + hoursAgo) * 60 + minutesAgo) * 60000);
    return clockDate;
  };

  const parteAveria = bytes(
    'PARTE DE AVERÍA · Aseo planta 2\n' +
    '--------------------------------\n' +
    'Fecha: ' + baseNow.toLocaleDateString('es-ES') + '\n' +
    'Ubicación: pasillo norte, junto a dirección.\n' +
    'Descripción: goteo constante bajo el lavabo. El agua se acumula en el falso techo del pasillo inferior.\n' +
    'Prioridad: alta (zona con paso de personal).\n',
  );

  const capturaError = bytes(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
      <rect width="640" height="360" fill="#f4f6fb"/>
      <rect x="32" y="28" width="576" height="304" rx="12" fill="#ffffff" stroke="#e3e7f0"/>
      <rect x="32" y="28" width="576" height="42" rx="12" fill="#1f2437"/>
      <rect x="32" y="58" width="576" height="12" fill="#1f2437"/>
      <circle cx="56" cy="49" r="6" fill="#ed5565"/><circle cx="76" cy="49" r="6" fill="#f8ac59"/><circle cx="96" cy="49" r="6" fill="#1ab394"/>
      <text x="60" y="112" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#1f2437">Exportar informe mensual</text>
      <rect x="60" y="136" width="240" height="34" rx="6" fill="#eef0f6"/>
      <text x="74" y="158" font-family="Arial, sans-serif" font-size="13" fill="#6b7280">Periodo: noviembre 2026</text>
      <rect x="60" y="190" width="130" height="34" rx="6" fill="#1ab394"/>
      <text x="79" y="212" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#ffffff">Exportar CSV</text>
      <rect x="60" y="250" width="520" height="56" rx="8" fill="#fdecec" stroke="#f5c2c7"/>
      <text x="80" y="274" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#b42318">Error 500 · No se pudo generar el informe</text>
      <text x="80" y="294" font-family="Arial, sans-serif" font-size="12" fill="#8a2c2c">El filtro de fechas devolvió un rango vacío (fin anterior a inicio).</text>
    </svg>`,
  );

  // 1 · Cerrada con un rechazo intermedio (Sistemas)
  go(42, 5);
  const i1 = repo.createIncident(marta, {
    title: 'El portátil de Nóminas no arranca tras la actualización',
    description: 'Desde la actualización de anoche, el portátil muestra una pantalla azul al iniciar y no permite acceder a la aplicación de nóminas. El equipo es imprescindible para cerrar la nómina de este mes.',
    typologyId: T_AVERIA,
    departmentId: D_SISTEMAS,
  });
  go(42, 4);
  repo.addComment(marta, i1, 'El error aparece justo después del logo de Windows. He probado a iniciar en modo seguro y tampoco responde.');
  go(42, 3, 30);
  repo.addFollower(marta, i1, sara);
  go(41, 20);
  repo.addFollower(lucia, i1, diego);
  go(41, 18);
  repo.acceptIncident(diego, i1);
  go(40, 5);
  repo.addComment(diego, i1, 'He comprobado memoria y disco: el disco presenta errores SMART. Voy a preparar un equipo de sustitución con el software de nóminas.');
  go(38, 4);
  repo.submitResolution(
    diego,
    i1,
    resId('Avería informática', 'Reemplazo de equipo'),
    'Se sustituye el equipo por un portátil de stock y se migran los datos del perfil.',
  );
  go(37, 6);
  repo.rejectClose(marta, i1, 'El equipo nuevo no tiene instalada la aplicación de nóminas ni la impresora fiscal. No puedo comprobar la nómina así.');
  go(36, 5);
  repo.addComment(diego, i1, 'Instalada la aplicación de nóminas y configurada la impresora. Migrados los datos y comprobada la generación del fichero de prueba.');
  go(35, 6);
  repo.submitResolution(
    diego,
    i1,
    resId('Avería informática', 'Reemplazo de equipo'),
    'Equipo de sustitución entregado con el software de nóminas instalado, datos migrados e impresora configurada. Pendiente de validación por Nóminas.',
  );
  go(34, 2);
  repo.confirmClose(marta, i1);

  // 2 · Pendiente de cierre (Mantenimiento) · incluye adjunto y seguidora
  go(6, 6);
  const i2 = repo.createIncident(sergio, {
    title: 'Fuga de agua en el aseo de la planta 2',
    description: 'Hay una fuga bajo el lavabo del aseo de la planta 2. El agua está empapando el falso techo del pasillo inferior y aumenta con el uso.',
    typologyId: T_MANTENIMIENTO,
    departmentId: D_MANTENIMIENTO,
    attachments: [{ name: 'parte-averia.txt', type: 'text/plain', data: parteAveria }],
  });
  go(6, 5);
  repo.addComment(sergio, i2, 'El agua empieza a salir por la base del lavabo y ya hay una mancha en el techo del pasillo de abajo. He acordonado la zona.');
  go(6, 4, 30);
  repo.addFollower(elena, i2, elena);
  go(5, 8);
  repo.acceptIncident(raul, i2);
  go(5, 7);
  repo.addComment(raul, i2, 'Localizado el tramo: el sifón está fisurado. Voy a cerrar la llave de paso y sustituirlo esta misma semana.');
  go(5, 6, 30);
  repo.addComment(elena, i2, '¿Será necesario cortar el agua de toda la planta? Si es así, avisad con antelación porque hay visitas por la mañana.');
  go(4, 5);
  repo.addComment(raul, i2, 'Solo afectará al aseo de la planta 2. El resto de la planta no se quedará sin suministro.');
  go(1, 3);
  repo.submitResolution(
    raul,
    i2,
    resId('Mantenimiento de instalaciones', 'Reparación realizada'),
    'Sustituido el sifón y revisada la junta del desagüe. Sin fuga tras 24 horas de uso. Se ha secado y saneado el falso techo afectado.',
  );

  // 3 · En curso (Sistemas)
  go(3, 2);
  const i3 = repo.createIncident(cristina, {
    title: 'No puedo acceder al ERP tras el cambio de contraseña',
    description: 'Al iniciar sesión en el ERP con la contraseña nueva, la aplicación devuelve «usuario o clave incorrectos» y bloquea la cuenta tras tres intentos.',
    typologyId: T_ACCESO,
    departmentId: D_SISTEMAS,
  });
  go(3, 1, 30);
  repo.addFollower(cristina, i3, diego);
  go(2, 20);
  repo.acceptIncident(sara, i3);
  go(2, 18);
  repo.addComment(cristina, i3, 'El error aparece en el portal web y también en el cliente de escritorio. La contraseña del correo sí funciona.');
  go(1, 2);
  repo.addComment(sara, i3, 'He restablecido la cuenta y desbloqueado el usuario. Estoy revisando la sincronización con el directorio activo antes de pedirte que lo pruebes de nuevo.');

  // 4 · Creada pendiente de aceptación (Sistemas) · Elena es seguidora
  go(0, 7);
  const i4 = repo.createIncident(raul, {
    title: 'El lector de códigos del almacén no conecta con el inventario',
    description: 'El lector portátil registra las lecturas, pero al sincronizar no actualiza las existencias en el inventario. Afecta a las entregas de material de esta semana.',
    typologyId: T_AVERIA,
    departmentId: D_SISTEMAS,
  });
  go(0, 6);
  repo.addFollower(raul, i4, elena);

  // 5 · En curso (Sistemas) · abierta por Elena
  go(4, 3);
  const i5 = repo.createIncident(elena, {
    title: 'Revisar permisos de la carpeta compartida de Dirección',
    description: 'La carpeta compartida de Dirección debe ser accesible solo para el equipo directivo y las personas responsables de departamento. Actualmente hay más cuentas con acceso del necesario.',
    typologyId: T_ACCESO,
    departmentId: D_SISTEMAS,
  });
  go(3, 8);
  repo.acceptIncident(lucia, i5);
  go(2, 6);
  repo.addComment(lucia, i5, 'He revisado los grupos del directorio: hay 6 personas fuera de Dirección con acceso de escritura. Preparo la propuesta de permisos correctos.');
  go(1, 4);
  repo.addComment(elena, i5, 'Perfecto. Mantén el acceso de lectura para los responsables de departamento, aunque no sean de Dirección.');

  // 6 · Cerrada (Personas)
  go(25, 4);
  const i6 = repo.createIncident(diego, {
    title: 'Consulta sobre días de permiso por mudanza',
    description: 'Me mudo el próximo mes y quiero saber cuántos días de permiso retribuido me corresponden y cómo debo solicitarlos.',
    typologyId: T_PERSONAL,
    departmentId: D_PERSONAS,
  });
  go(25, 3);
  repo.addFollower(diego, i6, marta);
  go(24, 9);
  repo.acceptIncident(nuria, i6);
  go(24, 8);
  repo.addComment(diego, i6, 'La mudanza será dentro de la misma provincia. ¿Cambia algo respecto a un traslado entre provincias?');
  go(24, 6);
  repo.addComment(nuria, i6, 'El convenio recoge 2 días por mudanza dentro de la misma provincia. Se solicitan con al menos 15 días de antelación.');
  go(23, 7);
  repo.submitResolution(
    nuria,
    i6,
    resId('Gestión de personal', 'Información facilitada'),
    'Se informa a Diego de los 2 días de permiso disponibles, del plazo de solicitud y del formulario interno que debe cumplimentar.',
  );
  go(22, 5);
  repo.confirmClose(diego, i6);

  // 7 · Cerrada (Administración y Finanzas)
  go(33, 5);
  const i7 = repo.createIncident(carlos, {
    title: 'Reposición de filtros y recambios para climatización',
    description: 'Necesitamos reponer filtros de la unidad de tratamiento de aire y dos correas del ventilador de la sala técnica. Sin ellos no podemos completar el mantenimiento trimestral.',
    typologyId: T_MATERIAL,
    departmentId: D_ADMIN,
  });
  go(33, 4);
  repo.addFollower(carlos, i7, raul);
  go(32, 9);
  repo.acceptIncident(cristina, i7);
  go(32, 8);
  repo.addComment(carlos, i7, 'Adjunto referencias del fabricante en el parte de mantenimiento. El proveedor habitual suele tardar unos cinco días hábiles.');
  go(31, 7);
  repo.submitResolution(
    cristina,
    i7,
    resId('Solicitud de material o compra', 'Pedido realizado'),
    'Emitido pedido al proveedor habitual con las referencias indicadas. Entrega prevista en 5 días hábiles.',
  );
  go(29, 6);
  repo.confirmClose(carlos, i7);

  // 8 · Pendiente de cierre (Dirección General) · asignada a Elena
  go(8, 5);
  const i8 = repo.createIncident(nuria, {
    title: 'Consulta sobre el plan de formación 2027',
    description: 'Desde Personas queremos saber si el plan de formación de 2027 incluirá cursos de idiomas y formación en herramientas de gestión de proyectos para el resto de departamentos.',
    typologyId: T_PERSONAL,
    departmentId: D_DIRECCION,
  });
  go(8, 4);
  repo.addFollower(nuria, i8, pablo);
  go(7, 9);
  repo.acceptIncident(elena, i8);
  go(6, 7);
  repo.addComment(nuria, i8, '¿Se incluirán cursos de idiomas para atención al público? Sería lo más demandado por el equipo.');
  go(5, 6);
  repo.addComment(elena, i8, 'Estamos cerrando el catálogo con el borrador de Personas. La formación en idiomas tendrá una línea específica.');
  go(2, 4);
  repo.submitResolution(
    elena,
    i8,
    resId('Gestión de personal', 'Información facilitada'),
    'Se comparte con Personas el borrador del plan 2027: incluye una línea de idiomas para atención al público y un itinerario de herramientas de gestión de proyectos. Queda pendiente la aprobación final en comité de dirección.',
  );

  // 9 · Creada pendiente de aceptación (Dirección General)
  go(1, 5);
  repo.createIncident(pablo, {
    title: 'Consulta sobre el nuevo protocolo de visitas',
    description: 'Las personas que hacen visitas concertadas necesitan saber si deben recoger el documento de identidad en recepción y si el protocolo cambia para proveedores habituales.',
    typologyId: T_PERSONAL,
    departmentId: D_DIRECCION,
  });

  // 10 · En curso (Mantenimiento) · abierta por Elena
  go(12, 6);
  const i10 = repo.createIncident(elena, {
    title: 'Revisión de la iluminación de emergencia en el garaje',
    description: 'En la última simulacro se detectaron tres luminarias de emergencia del garaje que no se encendían al cortar el suministro. Es necesario revisar el resto de la planta.',
    typologyId: T_MANTENIMIENTO,
    departmentId: D_MANTENIMIENTO,
  });
  go(11, 8);
  repo.acceptIncident(carlos, i10);
  go(9, 5);
  repo.addComment(carlos, i10, 'Se han revisado 18 luminarias: 3 con batería agotada y 1 con el transformador dañado. He solicitado los recambios a Administración.');

  // 11 · Cerrada (Mantenimiento)
  go(55, 4);
  const i11 = repo.createIncident(sara, {
    title: 'Revisión anual de extintores y señalización',
    description: 'Según el plan de prevención, toca revisar los extintores y la señalización de evacuación de todas las plantas.',
    typologyId: T_MANTENIMIENTO,
    departmentId: D_MANTENIMIENTO,
  });
  go(54, 9);
  repo.acceptIncident(beatriz, i11);
  go(53, 8);
  repo.addComment(beatriz, i11, 'Inventariados 34 extintores. Seis necesitan recarga y dos señales fotoluminiscentes están deterioradas.');
  go(52, 6);
  repo.submitResolution(
    beatriz,
    i11,
    resId('Mantenimiento de instalaciones', 'Trabajo programado'),
    'Se programa la recarga de 6 extintores y la sustitución de 2 señales para la semana del 12. El resto queda revisado y precintado.',
  );
  go(50, 5);
  repo.confirmClose(sara, i11);

  // 12 · Cerrada (Sistemas)
  go(68, 6);
  const i12 = repo.createIncident(javier, {
    title: 'La impresora de facturación duplica los albaranes',
    description: 'Al imprimir un albarán desde Facturación, la impresora saca dos copias aunque solo se solicite una. Está ocurriendo desde el cambio de equipo de la semana pasada.',
    typologyId: T_AVERIA,
    departmentId: D_SISTEMAS,
  });
  go(68, 5);
  repo.addFollower(javier, i12, cristina);
  go(67, 8);
  repo.acceptIncident(diego, i12);
  go(67, 7);
  repo.addComment(diego, i12, 'El driver instalado no es el oficial del modelo: es genérico y envía la página dos veces cuando el documento lleva copias configuradas.');
  go(66, 5);
  repo.submitResolution(
    diego,
    i12,
    resId('Avería informática', 'Resuelto por configuración'),
    'Instalado el driver oficial, eliminada la cola duplicada y verificado un albarán de prueba con una sola copia.',
  );
  go(65, 4);
  repo.confirmClose(javier, i12);

  // 13 · En curso (Administración y Finanzas) · Elena es seguidora
  go(9, 4);
  const i13 = repo.createIncident(lucia, {
    title: 'Compra de monitores ergonómicos para el equipo de soporte',
    description: 'El equipo de soporte pasa ocho horas al día frente a pantallas de 19 pulgadas. Solicitamos tres monitores ergonómicos regulables en altura para reducir molestias cervicales.',
    typologyId: T_MATERIAL,
    departmentId: D_ADMIN,
  });
  go(9, 3);
  repo.addFollower(lucia, i13, elena);
  go(8, 9);
  repo.acceptIncident(cristina, i13);
  go(7, 6);
  repo.addComment(cristina, i13, 'Solicitados tres presupuestos a proveedores homologados. Falta que llegue el tercero para comparar.');
  go(6, 5);
  repo.addComment(lucia, i13, 'El modelo ajustable en altura y con soporte de brazo es el que mejor encaja con el puesto. Cualquiera de los tres presupuestos debería incluirlo.');

  // 14 · Pendiente de cierre (Sistemas) · abierta por Elena · incluye captura
  go(7, 5);
  const i14 = repo.createIncident(elena, {
    title: 'Error al exportar el informe mensual de incidencias',
    description: 'Al pulsar «Exportar» en el informe mensual de incidencias aparece un error 500 y no se descarga ningún archivo. El resto de informes funcionan correctamente.',
    typologyId: T_AVERIA,
    departmentId: D_SISTEMAS,
  });
  go(7, 4);
  repo.addFollower(elena, i14, lucia);
  go(6, 9);
  repo.acceptIncident(diego, i14);
  go(6, 8);
  repo.addComment(elena, i14, 'Adjunto una captura del error. Ocurre tanto con el periodo de noviembre como con el acumulado del año.', [
    { name: 'captura-error.svg', type: 'image/svg+xml', data: capturaError },
  ]);
  go(5, 6);
  repo.addComment(diego, i14, 'Reproducido en preproducción. El fallo está en cómo se construye el rango de fechas cuando el mes tiene 30 días.');
  go(1, 4);
  repo.submitResolution(
    diego,
    i14,
    resId('Avería informática', 'Resuelto por configuración'),
    'Corregido el cálculo del rango de fechas en el generador del informe. Verificada la exportación de noviembre, diciembre y del acumulado anual.',
  );

  // 15 · Creada pendiente de aceptación (Administración y Finanzas)
  go(2, 5);
  repo.createIncident(raul, {
    title: 'Duda sobre el cobro de horas extra en la última nómina',
    description: 'En la nómina de este mes aparecen 6 horas extra cuando realicé 10. Quiero revisar el detalle antes de reclamar nada.',
    typologyId: T_PERSONAL,
    departmentId: D_ADMIN,
  });

  // 16 · Cerrada (Dirección General)
  go(20, 5);
  const i16 = repo.createIncident(cristina, {
    title: 'Reclamación de un cliente por retraso en la entrega',
    description: 'Un cliente ha presentado una reclamación formal porque el pedido llegó con cuatro días de retraso respecto a la fecha comprometida en el albarán.',
    typologyId: T_RECLAMACION,
    departmentId: D_DIRECCION,
  });
  go(20, 4);
  repo.addFollower(cristina, i16, javier);
  go(19, 9);
  repo.acceptIncident(elena, i16);
  go(19, 8);
  repo.addComment(elena, i16, 'He contactado con el cliente para disculparnos y explicar la incidencia con el transportista. Solicita una compensación en la próxima factura.');
  go(18, 6);
  repo.submitResolution(
    elena,
    i16,
    resId('Reclamación de cliente', 'Resuelto y comunicado al cliente'),
    'Se comunica al cliente la solución acordada con Administración: aplazamiento del cargo de transporte en la próxima factura y seguimiento personalizado del próximo pedido.',
  );
  go(17, 5);
  repo.confirmClose(cristina, i16);

  // 17 · Cerrada (Mantenimiento)
  go(28, 4);
  const i17 = repo.createIncident(marta, {
    title: 'Señalización de salida de emergencia deteriorada en almacén',
    description: 'La señal luminosa de salida de emergencia situada sobre la puerta del almacén parpadea y en dos ocasiones no se ha iluminado durante la prueba semanal.',
    typologyId: T_SEGURIDAD,
    departmentId: D_MANTENIMIENTO,
  });
  go(27, 9);
  repo.acceptIncident(carlos, i17);
  go(27, 7);
  repo.submitResolution(
    carlos,
    i17,
    resId('Seguridad y prevención', 'Riesgo corregido'),
    'Sustituida la señal luminosa y revisado el circuito de emergencia de la zona. Comprobado el encendido en tres ciclos consecutivos.',
  );
  go(26, 5);
  repo.confirmClose(marta, i17);

  // --- Correos simulados: los antiguos quedan leídos y algunos recientes también
  const readThreshold = new Date(baseNow.getTime() - 3 * 86400000).toISOString();
  run('UPDATE notifications SET read_at = created_at WHERE created_at < ?', [readThreshold]);
  const recentRead = new Date(baseNow.getTime() - 40 * 60000).toISOString();
  run('UPDATE notifications SET read_at = ? WHERE read_at IS NULL AND id % 4 = 0', [recentRead]);
}
