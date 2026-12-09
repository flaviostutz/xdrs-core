// prints the duration of the first argument (milliseconds) in short human form, using the ms dependency
import ms from 'ms';

const value = Number(process.argv[2] ?? '60000');
console.log(ms(value));
