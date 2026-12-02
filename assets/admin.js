(() => {
  'use strict';

  const CHAVE_ACESSO = 'quizacbr:admin';
  const $ = (id) => document.getElementById(id);
  let cfg = null;
  let sha = null;
  let alterado = false;
  let abertas = new Set();

  // ---------- acesso ----------
  function sugerirRepositorio() {
    // https://CONTA.github.io/REPO/admin.html
    const conta = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : '';
    const repo = location.pathname.split('/').filter(Boolean)[0] || '';
    return { dono: conta, repo: repo.endsWith('.html') ? '' : repo };
  }

  function lerAcesso() {
    let salvo = {};
    try { salvo = JSON.parse(localStorage.getItem(CHAVE_ACESSO)) || {}; } catch { salvo = {}; }
    const sug = sugerirRepositorio();
    $('gh-dono').value = salvo.dono || sug.dono;
    $('gh-repo').value = salvo.repo || sug.repo || 'quiz-acbr';
    $('gh-branch').value = salvo.branch || 'main';
    $('gh-token').value = salvo.token || '';
    $('gh-lembrar').checked = !!salvo.token;
  }

  function acesso() {
    return {
      dono: $('gh-dono').value.trim(),
      repo: $('gh-repo').value.trim(),
      branch: $('gh-branch').value.trim() || 'main',
      token: $('gh-token').value.trim(),
    };
  }

  function guardarAcesso() {
    const a = acesso();
    if (!$('gh-lembrar').checked) a.token = '';
    localStorage.setItem(CHAVE_ACESSO, JSON.stringify(a));
  }

  async function github(metodo, corpo) {
    const a = acesso();
    if (!a.dono || !a.repo || !a.token) throw new Error('preencha conta, repositório e token');
    const url = `https://api.github.com/repos/${encodeURIComponent(a.dono)}/${encodeURIComponent(a.repo)}/contents/config.json`
      + (metodo === 'GET' ? `?ref=${encodeURIComponent(a.branch)}` : '');
    const r = await fetch(url, {
      method: metodo,
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + a.token,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(corpo ? { 'Content-Type': 'application/json' } : {}),
      },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) {
      const motivos = { 401: 'token inválido ou expirado', 403: 'o token não tem permissão de escrita neste repositório',
        404: 'repositório ou config.json não encontrado (ou o token não tem acesso a ele)',
        409: 'o arquivo mudou no GitHub depois que você carregou; carregue de novo', 422: 'o GitHub recusou o conteúdo' };
      throw new Error(`HTTP ${r.status}: ${motivos[r.status] || json.message || 'erro'}`);
    }
    return json;
  }

  const base64ParaTexto = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, '')), (c) => c.charCodeAt(0)));
  function textoParaBase64(texto) {
    const bytes = new TextEncoder().encode(texto);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  async function carregar() {
    status('Carregando...');
    try {
      const j = await github('GET');
      cfg = JSON.parse(base64ParaTexto(j.content));
      sha = j.sha;
      guardarAcesso();
      normalizar();
      alterado = false;
      abertas = new Set();
      desenhar();
      $('editor').hidden = false;
      $('bt-salvar').disabled = false;
      status('Configuração carregada do GitHub.');
    } catch (e) {
      status('Não foi possível carregar: ' + e.message, true);
    }
  }

  async function salvar() {
    lerFormularioGeral();
    const erros = Comum.validarConfig(cfg);
    const pin = $('c-pin').value.trim();
    if (pin && !/^\d{4,8}$/.test(pin)) erros.unshift('o PIN precisa ter de 4 a 8 números');
    if (erros.length) { status('Corrija antes de salvar: ' + erros.slice(0, 4).join('; '), true); return; }
    if (pin) cfg.pinHash = await Comum.hashPin(pin);

    $('bt-salvar').disabled = true;
    status('Salvando no GitHub...');
    try {
      const texto = JSON.stringify(cfg, null, 2) + '\n';
      const j = await github('PUT', {
        message: 'Atualiza configuração do quiz',
        content: textoParaBase64(texto),
        sha,
        branch: acesso().branch,
      });
      sha = j.content.sha;
      alterado = false;
      $('c-pin').value = '';
      status('Salvo às ' + new Date().toLocaleTimeString('pt-BR') + '. O GitHub Pages publica em 1 a 2 minutos.');
    } catch (e) {
      status('Não foi possível salvar: ' + e.message, true);
    } finally {
      $('bt-salvar').disabled = false;
    }
  }

  function status(msg, erro) {
    const s = $('status');
    s.textContent = msg;
    s.classList.toggle('erro-texto', !!erro);
  }

  function marcarAlterado() {
    alterado = true;
    status('Há alterações não salvas.');
  }

  // ---------- modelo ----------
  function normalizar() {
    cfg.coletaDados = cfg.coletaDados || {};
    cfg.coletaDados.campos = cfg.coletaDados.campos || {};
    cfg.premios = cfg.premios || [];
    cfg.perguntas = cfg.perguntas || [];
    cfg.perguntas.forEach((p) => { if (!p.id) p.id = novoId(); });
  }

  function novoId() {
    const usados = new Set((cfg.perguntas || []).map((p) => p.id));
    let n = (cfg.perguntas || []).length + 1;
    let id;
    do { id = 'p' + String(n++).padStart(3, '0'); } while (usados.has(id));
    return id;
  }

  // ---------- formulario geral ----------
  function desenhar() {
    $('c-titulo').value = cfg.titulo || '';
    $('c-texto').value = cfg.texto || '';
    $('c-por-rodada').value = cfg.perguntasPorRodada || 8;
    $('c-volta').value = cfg.voltarInicioSeg ?? 30;
    $('c-inatividade').value = cfg.inatividadeSeg ?? 90;
    $('c-mostrar').checked = !!cfg.mostrarResposta;
    $('c-coleta').checked = !!cfg.coletaDados.ativo;
    $('c-consentimento').value = cfg.coletaDados.consentimento || '';
    desenharCampos();
    desenharPremios();
    desenharPerguntas();
  }

  function lerFormularioGeral() {
    if (!cfg) return;
    cfg.titulo = $('c-titulo').value.trim();
    cfg.texto = $('c-texto').value.trim();
    cfg.perguntasPorRodada = Math.max(1, parseInt($('c-por-rodada').value, 10) || 1);
    cfg.voltarInicioSeg = Math.max(0, parseInt($('c-volta').value, 10) || 0);
    cfg.inatividadeSeg = Math.max(0, parseInt($('c-inatividade').value, 10) || 0);
    cfg.mostrarResposta = $('c-mostrar').checked;
    cfg.coletaDados.ativo = $('c-coleta').checked;
    cfg.coletaDados.consentimento = $('c-consentimento').value.trim();
  }

  function desenharCampos() {
    const div = $('c-campos');
    div.innerHTML = '';
    Comum.CAMPOS.forEach((f) => {
      const caixa = document.createElement('div');
      const label = document.createElement('label');
      label.textContent = f.rotulo;
      const sel = document.createElement('select');
      [['obrigatorio', 'Obrigatório'], ['opcional', 'Opcional'], ['oculto', 'Não pedir']].forEach(([v, t]) => {
        const o = document.createElement('option');
        o.value = v; o.textContent = t;
        sel.appendChild(o);
      });
      sel.value = cfg.coletaDados.campos[f.chave] || 'oculto';
      sel.addEventListener('change', () => { cfg.coletaDados.campos[f.chave] = sel.value; marcarAlterado(); });
      caixa.append(label, sel);
      div.appendChild(caixa);
    });
  }

  // ---------- premios ----------
  function desenharPremios() {
    const div = $('c-premios');
    div.innerHTML = '';
    cfg.premios.sort((a, b) => b.de - a.de);
    cfg.premios.forEach((f, i) => {
      const linha = document.createElement('div');
      linha.className = 'faixa';
      linha.append(
        campoPremio('A partir de (%)', 'number', f.de, (v) => { f.de = Math.min(100, Math.max(0, parseInt(v, 10) || 0)); }),
        campoPremio('Resultado (título)', 'text', f.titulo, (v) => { f.titulo = v; }),
        campoPremio('Prêmio', 'text', f.premio, (v) => { f.premio = v; }),
        campoPremio('Mensagem', 'text', f.mensagem, (v) => { f.mensagem = v; }),
      );
      const rem = document.createElement('button');
      rem.type = 'button'; rem.className = 'perigo'; rem.textContent = 'Remover';
      rem.addEventListener('click', () => { cfg.premios.splice(i, 1); marcarAlterado(); desenharPremios(); });
      linha.appendChild(rem);
      div.appendChild(linha);
    });
  }

  function campoPremio(rotulo, tipo, valor, gravar) {
    const caixa = document.createElement('div');
    const label = document.createElement('label');
    label.textContent = rotulo;
    const input = document.createElement('input');
    input.type = tipo;
    if (tipo === 'number') { input.min = 0; input.max = 100; }
    input.value = valor ?? '';
    input.addEventListener('input', () => { gravar(input.value); marcarAlterado(); });
    if (tipo === 'number') input.addEventListener('change', desenharPremios);
    caixa.append(label, input);
    return caixa;
  }

  // ---------- perguntas ----------
  function desenharPerguntas() {
    const termo = $('c-busca').value.trim().toLowerCase();
    const div = $('c-perguntas');
    div.innerHTML = '';
    const ativas = cfg.perguntas.filter((p) => p.ativa !== false).length;
    const porRodada = parseInt($('c-por-rodada').value, 10) || 1;
    $('c-contador').textContent = `· ${cfg.perguntas.length} no banco, ${ativas} ativas`
      + (ativas < porRodada * 3 ? ` (para variar bem entre participantes, tenha pelo menos ${porRodada * 3} ativas)` : '');

    cfg.perguntas.forEach((p, i) => {
      const texto = [p.texto].concat(p.alternativas || []).join(' ').toLowerCase();
      if (termo && !texto.includes(termo)) return;
      div.appendChild(cartaoPergunta(p, i));
    });
  }

  function cartaoPergunta(p, i) {
    const caixa = document.createElement('div');
    caixa.className = 'pergunta' + (p.ativa === false ? ' inativa' : '');
    const cab = document.createElement('div');
    cab.className = 'pergunta-cab';
    const titulo = document.createElement('b');
    titulo.textContent = `${i + 1}. ${p.texto || '(sem texto)'}`;
    const info = document.createElement('span');
    info.className = 'contador';
    info.textContent = p.ativa === false ? 'inativa' : 'ativa';
    cab.append(titulo, info);
    cab.addEventListener('click', () => {
      if (abertas.has(p.id)) abertas.delete(p.id); else abertas.add(p.id);
      desenharPerguntas();
    });
    caixa.appendChild(cab);
    if (abertas.has(p.id)) caixa.appendChild(editorPergunta(p, i));
    return caixa;
  }

  function editorPergunta(p, i) {
    const ed = document.createElement('div');
    const lt = document.createElement('label');
    lt.textContent = 'Pergunta';
    const tt = document.createElement('textarea');
    tt.value = p.texto || '';
    tt.addEventListener('input', () => { p.texto = tt.value; marcarAlterado(); });
    tt.addEventListener('change', desenharPerguntas);
    ed.append(lt, tt);

    const la = document.createElement('label');
    la.textContent = 'Alternativas (marque a certa)';
    ed.appendChild(la);
    p.alternativas = p.alternativas || [];
    p.alternativas.forEach((alt, k) => {
      const linha = document.createElement('div');
      linha.className = 'alt';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'certa-' + p.id;
      radio.checked = p.correta === k;
      radio.title = 'Alternativa certa';
      radio.addEventListener('change', () => { p.correta = k; marcarAlterado(); });
      const input = document.createElement('input');
      input.type = 'text';
      input.value = alt;
      input.addEventListener('input', () => { p.alternativas[k] = input.value; marcarAlterado(); });
      const rem = document.createElement('button');
      rem.type = 'button'; rem.textContent = '✕'; rem.title = 'Remover alternativa';
      rem.disabled = p.alternativas.length <= 2;
      rem.addEventListener('click', () => {
        p.alternativas.splice(k, 1);
        if (p.correta === k) p.correta = -1; else if (p.correta > k) p.correta--;
        marcarAlterado(); desenharPerguntas();
      });
      linha.append(radio, input, rem);
      ed.appendChild(linha);
    });

    const acoes = document.createElement('div');
    acoes.className = 'acoes';
    const add = botao('+ Alternativa', () => { p.alternativas.push(''); marcarAlterado(); desenharPerguntas(); });
    add.disabled = p.alternativas.length >= 6;
    const ativa = botao(p.ativa === false ? 'Ativar' : 'Desativar', () => { p.ativa = p.ativa === false; marcarAlterado(); desenharPerguntas(); });
    const dup = botao('Duplicar', () => {
      const copia = JSON.parse(JSON.stringify(p));
      copia.id = novoId();
      cfg.perguntas.splice(i + 1, 0, copia);
      abertas.add(copia.id);
      marcarAlterado(); desenharPerguntas();
    });
    const rem = botao('Excluir pergunta', () => {
      if (!confirm('Excluir esta pergunta?')) return;
      cfg.perguntas.splice(i, 1);
      marcarAlterado(); desenharPerguntas();
    }, 'perigo');
    acoes.append(add, ativa, dup, rem);
    ed.appendChild(acoes);
    return ed;
  }

  function botao(texto, acao, classe) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = texto;
    if (classe) b.className = classe;
    b.addEventListener('click', acao);
    return b;
  }

  // ---------- importar / exportar ----------
  function exportar() {
    lerFormularioGeral();
    const blob = new Blob([JSON.stringify(cfg, null, 2) + '\n'], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'config.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function importar(arquivo) {
    try {
      const novo = JSON.parse(await arquivo.text());
      const erros = Comum.validarConfig(novo);
      if (erros.length && !confirm('O arquivo tem problemas: ' + erros.slice(0, 3).join('; ') + '\nImportar mesmo assim para corrigir aqui?')) return;
      cfg = novo;
      normalizar();
      abertas = new Set();
      desenhar();
      marcarAlterado();
      status('Arquivo importado. Revise e clique em "Salvar no GitHub".');
    } catch (e) {
      status('Arquivo inválido: ' + e.message, true);
    }
  }

  // ---------- eventos ----------
  $('bt-carregar').addEventListener('click', carregar);
  $('bt-esquecer').addEventListener('click', () => {
    $('gh-token').value = '';
    $('gh-lembrar').checked = false;
    guardarAcesso();
    status('Token apagado deste navegador.');
  });
  $('bt-salvar').addEventListener('click', salvar);
  $('bt-add-premio').addEventListener('click', () => {
    cfg.premios.push({ de: 0, titulo: '', premio: '', mensagem: '' });
    marcarAlterado(); desenharPremios();
  });
  $('bt-add-pergunta').addEventListener('click', () => {
    const p = { id: novoId(), texto: '', alternativas: ['', '', '', ''], correta: 0, ativa: true };
    cfg.perguntas.push(p);
    abertas.add(p.id);
    $('c-busca').value = '';
    marcarAlterado(); desenharPerguntas();
  });
  $('bt-exportar').addEventListener('click', exportar);
  $('bt-importar').addEventListener('click', () => $('arq-importar').click());
  $('arq-importar').addEventListener('change', (e) => { if (e.target.files[0]) importar(e.target.files[0]); e.target.value = ''; });
  $('c-busca').addEventListener('input', desenharPerguntas);
  $('c-por-rodada').addEventListener('change', desenharPerguntas);
  ['c-titulo', 'c-texto', 'c-por-rodada', 'c-volta', 'c-inatividade', 'c-mostrar', 'c-coleta', 'c-consentimento', 'c-pin']
    .forEach((id) => $(id).addEventListener('input', marcarAlterado));
  window.addEventListener('beforeunload', (e) => { if (alterado) { e.preventDefault(); e.returnValue = ''; } });

  lerAcesso();
})();
