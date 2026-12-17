// Geometric toolbar icons. The start page keeps its original illustrations.
const paths = {
  plane: 'M2 10 22 2 16 22 10 15 7 19 7 13Z M7 13 22 2 10 15',
  home: 'M3 10 12 3 21 10V19Q21 21 19 21H15V14H9V21H5Q3 21 3 19Z',
  bookmark: 'M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-5Z',
  history: 'M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l4 2',
  star: 'M12 2 15 8.5 22 9.5 17 14.5 18.2 21 12 17.8 5.8 21 7 14.5 2 9.5 9 8.5Z',
  left: 'M20 12H4M11 5 4 12 11 19',
  forward: 'M4 12H20M13 5 20 12 13 19',
  refresh: 'M20 10a8.5 8.5 0 1 0 0 5M20 4v6h-6',
  newTab: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  x: 'M5 5 19 19M19 5 5 19',
  square: 'M4 4h16v16H4Z',
  expand: 'M6 9l6 6 6-6',
  search: 'M16 16l5 5M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0Z',
  download: 'M12 3v12M6 9l6 6 6-6M3 16v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3',
  menu: 'M3 6h18M3 12h18M3 18h18',
  leaf: 'M21 3C15 7 3 3 4 15A7 7 0 0 0 11 21Q22 21 21 3ZM3 22 15 10',
  gear: 'M10 2h4l.6 2.5 2.5 1.4 2.5-.6 2 3.4-1.9 2v2.6l1.9 2-2 3.4-2.5-.6-2.5 1.4L14 22h-4l-.6-2.5-2.5-1.4-2.5.6-2-3.4 1.9-2v-2.6l-1.9-2 2-3.4 2.5.6 2.5-1.4Z M15.5 12a3.5 3.5 0 1 0-7 0 3.5 3.5 0 1 0 7 0',
  right: 'M3 12Q10 11 21 12M13 4Q18 8 21 12L13 19',
  plus: 'M3 12Q11 11.6 21 12M12 3Q11 12 12 21',
  down: 'M5 9 12 16 19 9',
  spark: 'M12 1Q12 11 20 12Q12 13 11 23Q11 13 3 12Q11 11 12 1Z',
  image:
    'M3 4Q12 3 21 4L21 20 3 20ZM3 17 10 10 15 16 18 13 21 16M16 7a1 1 0 1 0 .1 0',
  tune: 'M2 7 5 7M11 7 22 6.7M2 17 13 17M19 17 22 17M8 4a3 3 0 1 0 .1 0M16 14a3 3 0 1 0 .1 0',
  offline: 'M4 4 20 21M8 18C2 20 0 11 6 10M10 5Q16 2 18 10Q24 10 21 16',
  moon: 'M20 16Q8 17 10 3C-3 7 5 28 20 16Z',
  globe:
    'M12 2C-1 2 -1 22 12 22S25 2 12 2ZM12 2Q4 12 12 22Q20 12 12 2M2 12 22 12',
  lock: 'M5 10 19 10 19 21 5 21ZM8 10C7 0 17 0 16 10',
  edit: 'M3 21 4 16 17 3 21 7 8 20ZM14 6 18 10',
}
function icon(name) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' +
    paths[name] +
    '"/></svg>'
  )
}
document
  .querySelectorAll('[data-i]')
  .forEach((i) => (i.innerHTML = icon(i.dataset.i)))
