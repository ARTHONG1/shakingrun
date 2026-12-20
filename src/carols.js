// 전통 캐럴을 C장조로 편곡. 한 칸은 8분음표, '-'는 앞 음을 연장.
// 4/4는 두 박마다, 3/4는 한 마디마다 화음 지정. 소문자는 한 옥타브 위.
export const notes = { L:-5, M:-3, B:-1, C:0, D:2, E:4, F:5, G:7, A:9, H:11, c:12, d:14, e:16 };
export const chords = { C:[0,4,7], F:[5,9,12], G:[-5,-1,2], a:[-3,0,4], d:[2,5,9], D:[2,6,9] };
function song(title, bpm, beats, bars) {
  return { title, bpm, beats, bars: bars.map(bar => bar.split(' ')) };
}
const halls = ['G--FE-D- CG','C-D-E-C- CC','DEFDE-DC GC','B-D-C--- GC'];
const deck = song('Deck the Halls', 104, 4, [
  ...halls, ...halls,
  'D--EF-D- Gd','E--FG-D- CG','EFGAHcHd FG','c-H-A-G- CG',
  'G--FE-D- CG','C-D-E-C- CC','AAAAG-FE FC','D---C--- GC',
]);
const jingle = ['E-E-E--- CC','E-E-E--- CC','E-G-C--D CC','E------- CC','F-F-F-F- FF'];
const race = song('Jingle Bells', 132, 4, [
  ...jingle,'F-E-E-EE FC','E-D-D-E- CG','D---G--- GG',
  ...jingle,'F-E-E-EE FC','G-G-F-D- CG','C------- CC',
  // 썰매가 달리는 절과 후렴을 교대한다.
  'L-E-D-C- CC','L------- CC','L-E-D-C- CC','M------- FF',
  'M-F-E-D- dG','B------- GG','G-G-F-D- GG','E------- CC',
  'L-E-D-C- CC','L------- CC','L-E-D-C- CC','M------- FF',
  'M-F-E-D- dG','G-G-G-G- GG','A-G-F-D- FG','C---G--- CG',
]);
const joy = song('Joy to the World', 160, 4, [
  'c---H--A CG','G-----FE CC','D---C--- GC','G---A--- CF',
  'A---H--- FG','H---c--- GC','c-c-HAGF CG','E---E-E- CC',
]);
const wish = song('We Wish You a Merry Christmas', 120, 3, [
  'C-CDCB C','M-M-D- F','D-DEDC D','B-L-E- G',
  'E-EFED C','C-M-LL F','M-D-B- G','C---L- C',
  'C-C-C- C','B---B- G','C-B-M- a','L---DD G',
  'E-D-C- C','M-L-LL F','M-D-B- G','C---L- C',
]);
export const songs = { home: { ...deck, bpm:86 }, intro:deck, race, fever:joy, finish:wish };
