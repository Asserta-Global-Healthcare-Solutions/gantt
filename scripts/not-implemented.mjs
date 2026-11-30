// Comandos de fases posteriores: fallan a proposito para no dar nunca un verde falso.
const [, , command = '?', ticket = '?'] = process.argv;
console.error(
  `'${command}' no esta implementado todavia (llega con ${ticket}). Salida distinta de 0 a proposito.`,
);
process.exit(1);
