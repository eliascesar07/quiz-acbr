(() => {
  'use strict';

  const CHAVE_PARTICIPACOES = 'quizacbr:participacoes';
  const CHAVE_TABLET = 'quizacbr:tablet';
  const CHAVE_ULTIMA_RODADA = 'quizacbr:ultimaRodada';
  const LETRAS = 'ABCDEF';

  const $ = (id) => document.getElementById(id);
  let cfg = null;
  let rodada = null;
  let timerVolta = null;
  let timerInatividade = null;

  // ---------- armazenamento local ----------
  function lerParticipacoes() {
    try { return JSON.parse(localStorage.getItem(CHAVE_PARTICIPACOES)) || []; } catch { return []; }
  }
  function gravarParticipacoes(lista) {
    localStorage.setItem(CHAVE_PARTICIPACOES, JSON.stringify(lista));
  }
  function lerJSON(chave, padrao) {
    try { return JSON.parse(localStorage.getItem(chave)) ?? padrao; } catch { return padrao; }
  }

  // ---------- telas ----------
  function mostrar(id) {
    document.querySelectorAll('.tela').forEach((t) => t.classList.toggle('ativa', t.id === id));
    document.body.classList.remove('teclado');
    window.scrollTo(0, 0);
  }

  // Em tela cheia o Android nao rola a pagina ate o campo: o teclado cobria os ultimos campos.
  function subirCampoFocado(e) {
    if (!e.target.matches('input:not([type=checkbox])')) return;
    document.body.classList.add('teclado');
    setTimeout(encaixarCampoAcimaDoTeclado, 300);
  }

  // Rola so o necessario para o campo ficar logo acima do teclado.
  function encaixarCampoAcimaDoTeclado() {
    if (!campoDeTextoFocado()) return;
    const campo = document.activeElement.closest('.campo') || document.activeElement;
    const visivel = window.visualViewport ? visualViewport.height : window.innerHeight * 0.5;
    const folga = visivel * 0.06;
    const r = campo.getBoundingClientRect();
    let destino = null;
    if (r.bottom + folga > visivel) destino = window.scrollY + r.bottom + folga - visivel;
    else if (r.top < folga) destino = window.scrollY + r.top - folga;
    // scrollTo absoluto: chamado de novo no meio da animacao, nao soma rolagem.
    if (destino !== null) window.scrollTo({ top: Math.max(0, destino), behavior: 'smooth' });
  }

  function descerTela() {
    if (!document.body.classList.contains('teclado')) return;
    document.body.classList.remove('teclado');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Fechar o teclado pelo botao do Android nao tira o foco do campo: so a area visivel cresce de volta.
  function vigiarTeclado() {
    if (!window.visualViewport) return;
    let maior = visualViewport.height;
    visualViewport.addEventListener('resize', () => {
      const h = visualViewport.height;
      if (h > maior) maior = h;
      if (h >= maior * 0.9) descerTela();
      else encaixarCampoAcimaDoTeclado();
    });
  }

  function campoDeTextoFocado() {
    const a = document.activeElement;
    return !!a && $('form-dados').contains(a) && a.matches('input:not([type=checkbox])');
  }

  function pararTimers() {
    clearInterval(timerVolta);
    clearTimeout(timerInatividade);
  }

  function irParaInicio() {
    pararTimers();
    rodada = null;
    $('inicio-titulo').textContent = cfg.titulo || '';
    $('inicio-texto').textContent = cfg.texto || '';
    const n = qtdPorRodada();
    $('inicio-apoio').textContent = `${n} ${n === 1 ? 'pergunta sorteada' : 'perguntas sorteadas'} · toque para começar`;
    mostrar('tela-inicio');
  }

  // Quem sai no meio da rodada nao trava o tablet para o proximo.
  function vigiarInatividade() {
    clearTimeout(timerInatividade);
    const seg = Number(cfg.inatividadeSeg) || 0;
    if (seg > 0 && rodada) timerInatividade = setTimeout(irParaInicio, seg * 1000);
  }

  // ---------- tela cheia ----------
  function pedirTelaCheia() {
    const standalone = matchMedia('(display-mode: fullscreen)').matches;
    if (standalone || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
    document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  }
  document.addEventListener('pointerdown', () => { pedirTelaCheia(); vigiarInatividade(); }, true);

  // ---------- sorteio ----------
  function perguntasAtivas() {
    return (cfg.perguntas || []).filter((p) => p.ativa !== false);
  }
  function qtdPorRodada() {
    return Math.min(Number(cfg.perguntasPorRodada) || 1, perguntasAtivas().length);
  }

  // Evita repetir as perguntas da rodada anterior quando o banco permite:
  // quem esta na fila nao decora as respostas de quem jogou antes.
  function sortearPerguntas() {
    const ativas = perguntasAtivas();
    const n = qtdPorRodada();
    const anteriores = new Set(lerJSON(CHAVE_ULTIMA_RODADA, []));
    const novas = ativas.filter((p) => !anteriores.has(p.id));
    let escolhidas;
    if (novas.length >= n) {
      escolhidas = Comum.embaralhar(novas).slice(0, n);
    } else {
      const repetidas = Comum.embaralhar(ativas.filter((p) => anteriores.has(p.id)));
      escolhidas = Comum.embaralhar(novas.concat(repetidas.slice(0, n - novas.length)));
    }
    localStorage.setItem(CHAVE_ULTIMA_RODADA, JSON.stringify(escolhidas.map((p) => p.id)));
    return escolhidas.map((p) => ({
      id: p.id,
      texto: p.texto,
      opcoes: Comum.embaralhar(
        p.alternativas.map((texto, i) => ({ texto, certa: i === p.correta })).filter((o) => String(o.texto).trim())
      ),
    }));
  }

  // ---------- dados do participante ----------
  function camposAtivos() {
    const c = (cfg.coletaDados && cfg.coletaDados.campos) || {};
    return Comum.CAMPOS.filter((f) => c[f.chave] === 'obrigatorio' || c[f.chave] === 'opcional')
      .map((f) => ({ ...f, obrigatorio: c[f.chave] === 'obrigatorio' }));
  }

  function montarFormulario() {
    const div = $('campos');
    div.innerHTML = '';
    camposAtivos().forEach((f) => {
      const caixa = document.createElement('div');
      caixa.className = 'campo';
      caixa.dataset.campo = f.chave;
      const label = document.createElement('label');
      label.htmlFor = 'f-' + f.chave;
      label.textContent = f.rotulo + ' ';
      if (!f.obrigatorio) {
        const em = document.createElement('em');
        em.textContent = '(opcional)';
        label.appendChild(em);
      }
      const input = document.createElement('input');
      input.id = 'f-' + f.chave;
      input.autocomplete = 'off';
      if (f.chave === 'nome') { input.type = 'text'; input.maxLength = 80; input.autocapitalize = 'words'; }
      if (f.chave === 'email') { input.type = 'email'; input.inputMode = 'email'; input.maxLength = 120; }
      if (f.chave === 'celular') {
        input.type = 'tel'; input.inputMode = 'tel'; input.placeholder = '(11) 98765-4321';
        input.addEventListener('input', () => { input.value = Comum.mascaraCelular(input.value); });
      }
      if (f.chave === 'cnpj') {
        input.type = 'text'; input.placeholder = '00.000.000/0000-00'; input.autocapitalize = 'characters';
        input.addEventListener('input', () => { input.value = Comum.mascaraCnpj(input.value); });
      }
      const aviso = document.createElement('div');
      aviso.className = 'aviso';
      caixa.append(label, input, aviso);
      div.appendChild(caixa);
    });
    $('consentimento').checked = false;
    $('consentimento-texto').textContent = (cfg.coletaDados && cfg.coletaDados.consentimento) || '';
    $('consentimento-aviso').textContent = '';
  }

  function validarCampo(f, valor) {
    const v = String(valor || '').trim();
    if (!v) return f.obrigatorio ? 'Preencha este campo' : '';
    if (f.chave === 'nome' && v.length < 3) return 'Digite o nome completo';
    if (f.chave === 'celular' && !Comum.celularValido(v)) return 'Celular com DDD, ex.: (11) 98765-4321';
    if (f.chave === 'email' && !Comum.emailValido(v)) return 'E-mail inválido';
    if (f.chave === 'cnpj' && !Comum.cnpjValido(v)) return 'CNPJ inválido';
    return '';
  }

  function lerFormulario() {
    let ok = true;
    const dados = {};
    camposAtivos().forEach((f) => {
      const caixa = document.querySelector(`.campo[data-campo="${f.chave}"]`);
      const valor = $('f-' + f.chave).value.trim();
      const erro = validarCampo(f, valor);
      caixa.classList.toggle('invalido', !!erro);
      caixa.querySelector('.aviso').textContent = erro;
      if (erro) ok = false;
      dados[f.chave] = valor;
    });
    if (!$('consentimento').checked) {
      $('consentimento-aviso').textContent = 'Marque a autorização para continuar';
      ok = false;
    } else {
      $('consentimento-aviso').textContent = '';
    }
    return ok ? dados : null;
  }

  // ---------- rodada ----------
  function iniciarRodada(dados) {
    rodada = { dados: dados || {}, perguntas: sortearPerguntas(), atual: 0, acertos: 0 };
    const barra = $('progresso');
    barra.innerHTML = '';
    rodada.perguntas.forEach(() => barra.appendChild(document.createElement('span')));
    mostrarPergunta();
    vigiarInatividade();
  }

  function mostrarPergunta() {
    const i = rodada.atual;
    const q = rodada.perguntas[i];
    const total = rodada.perguntas.length;
    $('pergunta-selo').textContent = `Pergunta ${String(i + 1).padStart(2, '0')} · ${String(total).padStart(2, '0')}`;
    Array.from($('progresso').children).forEach((s, k) => s.classList.toggle('cheio', k <= i));
    $('pergunta-texto').textContent = q.texto;
    const div = $('respostas');
    div.innerHTML = '';
    div.classList.remove('travada');
    q.opcoes.forEach((o, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'resposta';
      const letra = document.createElement('span');
      letra.className = 'letra';
      letra.textContent = LETRAS[k];
      const texto = document.createElement('span');
      texto.textContent = o.texto;
      b.append(letra, texto);
      b.addEventListener('click', () => responder(o, b));
      div.appendChild(b);
    });
    mostrar('tela-pergunta');
  }

  function responder(opcao, botao) {
    const div = $('respostas');
    if (div.classList.contains('travada')) return;
    div.classList.add('travada');
    botao.classList.add('escolhida', opcao.certa ? 'acertou' : 'errou');
    if (opcao.certa) rodada.acertos++;

    let espera = 1000;
    if (cfg.mostrarResposta) {
      espera = 1600;
      const q = rodada.perguntas[rodada.atual];
      Array.from(div.children).forEach((b, k) => {
        if (q.opcoes[k].certa) b.classList.add('certa');
      });
    }
    setTimeout(() => {
      if (!rodada) return;
      rodada.atual++;
      if (rodada.atual < rodada.perguntas.length) mostrarPergunta();
      else finalizarRodada();
    }, espera);
  }

  function finalizarRodada() {
    clearTimeout(timerInatividade);
    const total = rodada.perguntas.length;
    const pct = total ? Math.round((100 * rodada.acertos) / total) : 0;
    const faixa = Comum.faixaDoPremio(cfg.premios || [], pct) || {};

    const agora = new Date();
    const lista = lerParticipacoes();
    lista.push({
      em: agora.toISOString(),
      tablet: localStorage.getItem(CHAVE_TABLET) || '',
      nome: rodada.dados.nome || '',
      celular: Comum.soDigitos(rodada.dados.celular || ''),
      email: rodada.dados.email || '',
      cnpj: Comum.limparCnpj(rodada.dados.cnpj || ''),
      acertos: rodada.acertos,
      total,
      pct,
      resultado: faixa.titulo || '',
      premio: faixa.premio || '',
      perguntas: rodada.perguntas.map((p) => p.id),
    });
    try { gravarParticipacoes(lista); } catch (e) { console.error('falha ao gravar participação', e); }

    $('resultado-acertos').textContent = rodada.acertos;
    $('resultado-total').textContent = '/' + total;
    $('resultado-meta').textContent = `${pct}% de acerto`;
    $('resultado-titulo').textContent = faixa.titulo || 'Obrigado por participar!';
    $('resultado-premio').textContent = faixa.premio || '';
    $('resultado-premio-caixa').style.display = faixa.premio ? '' : 'none';
    $('resultado-mensagem').textContent = faixa.mensagem || '';
    rodada = null;
    mostrar('tela-resultado');

    let resta = Number(cfg.voltarInicioSeg) || 0;
    $('resultado-contagem').textContent = '';
    if (resta > 0) {
      const passo = () => {
        $('resultado-contagem').textContent = `Voltando ao início em ${resta}s`;
        if (resta-- <= 0) irParaInicio();
      };
      passo();
      timerVolta = setInterval(passo, 1000);
    }
  }

  // ---------- area da equipe ----------
  let pinDigitado = '';
  let toquesCanto = [];

  function abrirPin() {
    pararTimers();
    rodada = null;
    pinDigitado = '';
    $('pin-visor').textContent = '';
    $('pin-erro').textContent = '';
    mostrar('tela-pin');
  }

  function montarTecladoPin() {
    const teclas = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', 'OK'];
    teclas.forEach((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = t;
      b.addEventListener('click', async () => {
        if (t === '⌫') pinDigitado = pinDigitado.slice(0, -1);
        else if (t === 'OK') {
          if ((await Comum.hashPin(pinDigitado)) === cfg.pinHash) abrirEquipe();
          else { $('pin-erro').textContent = 'PIN incorreto'; pinDigitado = ''; }
        } else if (pinDigitado.length < 8) pinDigitado += t;
        $('pin-visor').textContent = '•'.repeat(pinDigitado.length);
      });
      $('pin-teclas').appendChild(b);
    });
  }

  function abrirEquipe() {
    const lista = lerParticipacoes();
    const porPremio = {};
    lista.forEach((p) => { const k = p.premio || '(sem prêmio)'; porPremio[k] = (porPremio[k] || 0) + 1; });
    const comDados = lista.filter((p) => p.nome || p.celular || p.email || p.cnpj).length;
    const linhas = [['Participações', lista.length], ['Com dados preenchidos', comDados]]
      .concat(Object.entries(porPremio).map(([k, v]) => ['Prêmio: ' + k, v]));
    if (lista.length) {
      linhas.push(['Última', new Date(lista[lista.length - 1].em).toLocaleString('pt-BR')]);
    }
    const tb = $('equipe-resumo');
    tb.innerHTML = '';
    linhas.forEach(([a, b]) => {
      const tr = document.createElement('tr');
      const td1 = document.createElement('td'); td1.textContent = a;
      const td2 = document.createElement('td'); td2.textContent = b;
      tr.append(td1, td2);
      tb.appendChild(tr);
    });
    $('nome-tablet').value = localStorage.getItem(CHAVE_TABLET) || '';
    $('equipe-msg').textContent = '';
    $('bt-compartilhar').style.display = navigator.canShare ? '' : 'none';
    mostrar('tela-equipe');
  }

  function gerarCSV() {
    const campoCSV = (v) => {
      const s = String(v ?? '');
      return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const cab = ['Data', 'Hora', 'Tablet', 'Nome', 'Celular', 'Email', 'CNPJ', 'Acertos', 'Total', 'Percentual', 'Resultado', 'Premio'];
    const linhas = lerParticipacoes().map((p) => {
      const d = new Date(p.em);
      return [
        d.toLocaleDateString('pt-BR'), d.toLocaleTimeString('pt-BR'), p.tablet, p.nome,
        p.celular ? Comum.mascaraCelular(p.celular) : '', p.email, p.cnpj ? Comum.mascaraCnpj(p.cnpj) : '',
        p.acertos, p.total, p.pct, p.resultado, p.premio,
      ].map(campoCSV).join(';');
    });
    // BOM: o Excel em portugues abre o UTF-8 com acento certo.
    return '﻿' + [cab.join(';')].concat(linhas).join('\r\n');
  }

  function nomeArquivo() {
    const t = (localStorage.getItem(CHAVE_TABLET) || 'tablet').replace(/[^\w-]+/g, '_');
    const d = new Date();
    const data = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const hora = `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    return `quiz-acbr_${t}_${data}_${hora}.csv`;
  }

  function baixarCSV() {
    const blob = new Blob([gerarCSV()], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nomeArquivo();
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    $('equipe-msg').textContent = 'Arquivo gerado: ' + a.download;
  }

  async function compartilharCSV() {
    const arquivo = new File([gerarCSV()], nomeArquivo(), { type: 'text/csv' });
    if (!navigator.canShare || !navigator.canShare({ files: [arquivo] })) {
      $('equipe-msg').textContent = 'Este aparelho não compartilha arquivos. Use "Baixar CSV".';
      return;
    }
    try {
      await navigator.share({ files: [arquivo], title: 'Participações do quiz' });
      $('equipe-msg').textContent = 'Arquivo compartilhado.';
    } catch (e) {
      if (e.name !== 'AbortError') $('equipe-msg').textContent = 'Não foi possível compartilhar: ' + e.message;
    }
  }

  function apagarParticipacoes() {
    const n = lerParticipacoes().length;
    const resp = prompt(`Isto apaga as ${n} participações guardadas neste tablet e não tem volta.\nExporte o CSV antes.\nDigite APAGAR para confirmar:`);
    if (resp !== 'APAGAR') return;
    gravarParticipacoes([]);
    abrirEquipe();
    $('equipe-msg').textContent = 'Participações apagadas.';
  }

  // Cinco toques no canto superior esquerdo em ate 3 s abrem a area da equipe.
  function toqueNoCanto() {
    const agora = Date.now();
    toquesCanto = toquesCanto.filter((t) => agora - t < 3000);
    toquesCanto.push(agora);
    if (toquesCanto.length >= 5) { toquesCanto = []; abrirPin(); }
  }

  // ---------- configuracao ----------
  async function carregarConfig() {
    const r = await fetch('config.json', { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const c = await r.json();
    const erros = Comum.validarConfig(c);
    if (erros.length) throw new Error(erros.join('; '));
    return c;
  }

  function ligarEventos() {
    $('bt-iniciar').addEventListener('click', () => {
      if (cfg.coletaDados && cfg.coletaDados.ativo && camposAtivos().length) {
        montarFormulario();
        rodada = { dados: {} };
        vigiarInatividade();
        mostrar('tela-dados');
      } else {
        iniciarRodada();
      }
    });
    $('form-dados').addEventListener('focusin', subirCampoFocado);
    $('form-dados').addEventListener('click', subirCampoFocado);
    $('form-dados').addEventListener('focusout', () => setTimeout(() => {
      if (!campoDeTextoFocado()) descerTela();
    }, 150));
    vigiarTeclado();
    $('form-dados').addEventListener('submit', (e) => {
      e.preventDefault();
      const dados = lerFormulario();
      if (dados) iniciarRodada(dados);
    });
    $('bt-dados-voltar').addEventListener('click', irParaInicio);
    $('bt-nova').addEventListener('click', irParaInicio);
    $('bt-pin-voltar').addEventListener('click', irParaInicio);
    $('bt-equipe-voltar').addEventListener('click', irParaInicio);
    $('bt-baixar').addEventListener('click', baixarCSV);
    $('bt-compartilhar').addEventListener('click', compartilharCSV);
    $('bt-apagar').addEventListener('click', apagarParticipacoes);
    $('nome-tablet').addEventListener('change', (e) => localStorage.setItem(CHAVE_TABLET, e.target.value.trim()));
    $('canto').addEventListener('pointerdown', toqueNoCanto);
    window.addEventListener('hashchange', () => { if (location.hash === '#equipe') abrirPin(); });
  }

  async function iniciar() {
    mostrar('tela-carregando');
    try {
      cfg = await carregarConfig();
    } catch (e) {
      $('carregando-msg').textContent = 'Não foi possível carregar o quiz (' + e.message + '). Verifique a internet e recarregue.';
      $('carregando-msg').classList.add('erro-texto');
      return;
    }
    montarTecladoPin();
    ligarEventos();
    if (location.hash === '#equipe') abrirPin(); else irParaInicio();
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('service worker', e));
  }
  iniciar();
})();
