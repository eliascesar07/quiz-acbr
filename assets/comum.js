// Funcoes usadas pelo quiz e pelo admin.
const Comum = (() => {
  'use strict';

  const CAMPOS = [
    { chave: 'nome', rotulo: 'Nome' },
    { chave: 'celular', rotulo: 'Celular' },
    { chave: 'email', rotulo: 'E-mail' },
    { chave: 'cnpj', rotulo: 'CNPJ' },
  ];

  function numeroAleatorio(max) {
    const v = new Uint32Array(1);
    crypto.getRandomValues(v);
    return v[0] % max;
  }

  function embaralhar(lista) {
    const a = lista.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = numeroAleatorio(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Faixa com o maior "de" que o percentual alcanca.
  function faixaDoPremio(premios, pct) {
    const ordenadas = premios.slice().sort((x, y) => y.de - x.de);
    return ordenadas.find((f) => pct >= f.de) || ordenadas[ordenadas.length - 1] || null;
  }

  async function hashPin(pin) {
    const dados = new TextEncoder().encode('quizacbr:' + pin);
    const h = await crypto.subtle.digest('SHA-256', dados);
    return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  const soDigitos = (s) => String(s || '').replace(/\D/g, '');

  function mascaraCelular(s) {
    const d = soDigitos(s).slice(0, 11);
    if (d.length <= 2) return d.length ? '(' + d : '';
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }

  // Aceita o CNPJ numerico e o alfanumerico (letras nas 12 primeiras posicoes).
  function limparCnpj(s) {
    return String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 14);
  }

  function mascaraCnpj(s) {
    const c = limparCnpj(s);
    let r = c.slice(0, 2);
    if (c.length > 2) r += '.' + c.slice(2, 5);
    if (c.length > 5) r += '.' + c.slice(5, 8);
    if (c.length > 8) r += '/' + c.slice(8, 12);
    if (c.length > 12) r += '-' + c.slice(12, 14);
    return r;
  }

  function cnpjValido(s) {
    const c = limparCnpj(s);
    if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(c) || /^(.)\1{13}$/.test(c)) return false;
    const valor = (ch) => ch.charCodeAt(0) - 48;
    const dv = (base) => {
      const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
      let soma = 0;
      for (let i = 0; i < base.length; i++) soma += valor(base[i]) * pesos[i];
      const resto = soma % 11;
      return resto < 2 ? 0 : 11 - resto;
    };
    const d1 = dv(c.slice(0, 12));
    const d2 = dv(c.slice(0, 12) + d1);
    return c.slice(12) === `${d1}${d2}`;
  }

  const celularValido = (s) => /^[1-9]{2}9?\d{8}$/.test(soDigitos(s));
  const emailValido = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || '').trim());

  function validarConfig(cfg) {
    const erros = [];
    if (!cfg || typeof cfg !== 'object') return ['configuração vazia'];
    const ativas = (cfg.perguntas || []).filter((p) => p.ativa !== false);
    if (!ativas.length) erros.push('nenhuma pergunta ativa');
    if (!(cfg.perguntasPorRodada >= 1)) erros.push('perguntas por rodada precisa ser 1 ou mais');
    (cfg.perguntas || []).forEach((p, i) => {
      const n = i + 1;
      if (!String(p.texto || '').trim()) erros.push(`pergunta ${n}: sem texto`);
      const alts = (p.alternativas || []).filter((a) => String(a).trim());
      if (alts.length < 2) erros.push(`pergunta ${n}: precisa de pelo menos 2 alternativas`);
      if (!(p.correta >= 0 && p.correta < (p.alternativas || []).length) || !String(p.alternativas[p.correta] || '').trim()) {
        erros.push(`pergunta ${n}: marque a alternativa certa`);
      }
    });
    const premios = cfg.premios || [];
    if (!premios.length) erros.push('cadastre pelo menos uma faixa de prêmio');
    if (premios.length && !premios.some((f) => Number(f.de) === 0)) erros.push('falta a faixa que começa em 0%');
    const vistos = new Set();
    premios.forEach((f) => {
      if (!(f.de >= 0 && f.de <= 100)) erros.push(`faixa "${f.titulo || f.premio}": percentual fora de 0 a 100`);
      if (vistos.has(Number(f.de))) erros.push(`duas faixas começam em ${f.de}%`);
      vistos.add(Number(f.de));
    });
    return erros;
  }

  return {
    CAMPOS, embaralhar, faixaDoPremio, hashPin, soDigitos,
    mascaraCelular, mascaraCnpj, limparCnpj, cnpjValido, celularValido, emailValido, validarConfig,
  };
})();
