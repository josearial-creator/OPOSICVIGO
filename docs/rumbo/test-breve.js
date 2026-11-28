(() => {
  'use strict';
  const home = document.querySelector('#mi-dia .assistant-body');
  if (!home) return;

  const questions = [
    ['¿Qué referencia conserva tanto la fila como la columna al copiar una fórmula?', ['A1', '$A$1', '$A1'], 1, 'El signo $ fija la parte de la referencia que le sigue.'],
    ['¿Qué campo permite enviar una copia sin mostrar su destinatario a los demás?', ['CC', 'Para', 'CCO'], 2, 'CCO significa «con copia oculta».'],
    ['En una hoja de cálculo, ¿qué celdas incluye B2:B4?', ['B2, B3 y B4', 'Solo B2 y B4', 'B2, C2 y D2'], 0, 'Los dos puntos delimitan un rango continuo, incluidos sus extremos.'],
    ['¿Qué herramienta permite mostrar solo las filas que cumplen una condición?', ['Ordenar', 'Filtrar', 'Combinar celdas'], 1, 'El filtro oculta temporalmente las filas que no cumplen la condición.'],
    ['¿Qué función de un procesador de textos crea cartas personalizadas a partir de una lista de destinatarios?', ['Control de cambios', 'Salto de sección', 'Combinación de correspondencia'], 2, 'La combinación inserta en cada carta los campos de su destinatario.']
  ];
  const all = questions.map((_, i) => i);
  const key = 'rumbo-test-ofimatica-v1';
  const panel = document.createElement('section');
  panel.className = 'assistant-card';
  panel.id = 'test-breve';
  panel.innerHTML = '<h3>Test de ofimática</h3><div class="test-content"></div><p role="status"></p>';
  home.prepend(panel);
  const content = panel.querySelector('.test-content');
  const status = panel.querySelector('[role=status]');
  let session, raw, opened = false;

  function read() {
    raw = localStorage.getItem(key);
    session = raw === null ? {order: all, answers: []} : JSON.parse(raw);
    const {order, answers} = session;
    if (!Array.isArray(order) || !order.length || new Set(order).size !== order.length ||
        !order.every(i => all.includes(i)) || !Array.isArray(answers) || answers.length > order.length ||
        !answers.every(a => a && [0, 1, 2].includes(a.choice) && typeof a.doubt === 'boolean')) throw Error();
  }
  function save(next) {
    try {
      if (localStorage.getItem(key) !== raw) { load(); return; }
      const serialized = JSON.stringify(next);
      localStorage.setItem(key, serialized);
      session = next;
      raw = serialized;
      render();
    } catch { status.textContent = 'No se pudo guardar la respuesta en este navegador. Vuelve a intentarlo.'; }
  }
  function button(label, action, primary = false) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'button ' + (primary ? 'primary' : 'secondary');
    b.textContent = label;
    b.onclick = action;
    content.append(b);
  }
  function render() {
    content.replaceChildren();
    status.textContent = '';
    const {order, answers} = session;
    const count = answers.length;
    const description = document.createElement('p');
    content.append(description);
    if (count === order.length) {
      const review = order.filter((id, i) => answers[i].doubt || answers[i].choice !== questions[id][2]);
      const correct = order.filter((id, i) => answers[i].choice === questions[id][2]).length;
      description.textContent = 'Bloque terminado · ' + correct + ' de ' + count + ' aciertos.';
      const start = order => { opened = true; save({order, answers: []}); };
      if (review.length) button('Repasar fallos y dudas (' + review.length + ')', () => start(review), true);
      button('Repetir las 5 preguntas', () => start(all));
      return;
    }
    description.textContent = 'Práctica · Pregunta ' + (count + 1) + ' de ' + order.length;
    if (!opened) {
      button(count || raw ? 'Retomar estudio' : 'Empezar 5 preguntas', () => { opened = true; render(); }, true);
      return;
    }
    const [prompt, options, correct, explanation] = questions[order[count]];
    const form = document.createElement('form');
    const group = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = prompt;
    group.append(legend);
    options.forEach((option, i) => {
      const label = document.createElement('label');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'choice';
      radio.value = String(i);
      radio.required = true;
      label.append(radio, ' ' + option);
      group.append(label);
    });
    const doubt = document.createElement('input');
    doubt.type = 'checkbox';
    const label = document.createElement('label');
    label.append(doubt, ' He dudado');
    const submit = document.createElement('button');
    submit.className = 'button primary';
    submit.textContent = 'Comprobar respuesta';
    form.append(group, label, submit);
    content.append(form);
    form.onsubmit = e => {
      e.preventDefault();
      const choice = Number(new FormData(form).get('choice'));
      const next = {...session, answers: [...answers, {choice, doubt: doubt.checked}]};
      opened = false;
      save(next);
      if (session === next) {
        status.textContent = (choice === correct ? 'Correcto. ' : 'Respuesta correcta: ' + options[correct] + '. ') + explanation;
        const resume = count + 1 < order.length && content.querySelector('button');
        if (resume) { resume.textContent = 'Siguiente pregunta'; resume.focus(); }
      } else opened = true;
    };
  }
  function load() {
    try { read(); render(); }
    catch { content.replaceChildren(); status.textContent = 'No se pudo leer el progreso guardado en este navegador.'; }
  }
  window.addEventListener('storage', e => { if (e.key === key || e.key === null) load(); });
  load();
})();
