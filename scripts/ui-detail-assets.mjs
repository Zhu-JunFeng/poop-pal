// Original 24-unit rounded artwork, shared by buttons, menus and navigation.
import fs from 'node:fs';
const paths={
 back:'M18 8H9c-5 0-5 8 0 8h3M9 4 5 8l4 4',enter:'M4 12h14m-5-5 5 5-5 5',more:'M5 8h14v9H9l-4 3V8m3 4h.1m3.9 0h.1m3.9 0h.1',
 star:'m12 3 2.7 5.8 6.3.9-4.5 4.4 1.1 6.2L12 17.4l-5.6 2.9 1.1-6.2L3 9.7l6.3-.9Z',clock:'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16m0 4v5l3 2M5 3 2 6m17-3 3 3',
 bolt:'m13 3-8 11h6l-1 7 9-12h-6Z',hand:'M6 12V7c0-2 3-2 3 0v4-6c0-2 3-2 3 0v6-5c0-2 3-2 3 0v6-3c0-2 3-2 3 0v6c0 8-10 8-13 3l-3-5c-1-2 2-3 3-1l1 1',
 friends:'M9 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6m8 2a2.5 2.5 0 1 0 0 5M3 20v-4c0-5 12-5 12 0v4m3-7c3 0 4 2 4 4v3',frame:'M3 9V4h5m8 0h5v5m0 7v5h-5m-8 0H3v-5M8 16l3-4 3 2 3-5m-9-1h.1',
 ribbon:'M12 3a6 6 0 1 0 0 12 6 6 0 0 0 0-12m-4 11-2 7 6-3 6 3-2-7m-6-6h.1m3.9 0h.1',hanger:'M10 7c0-4 5-4 5-1 0 2-3 2-3 5L3 17c-1 1 0 3 1 3h16c2 0 2-2 1-3l-9-6',
 question:'M8 7c0-5 9-5 9 0 0 3-5 3-5 6m0 5v.2M4 17l-1 2m17-2 1 2',heart:'M12 20S1 13 3 7c2-6 8-3 9 0 1-3 7-6 9 0 2 6-9 13-9 13Z',
 leaf:'M4 20C1 8 9 3 21 3c0 12-5 20-17 17m0 0L15 9',book:'M12 6c-3-3-7-3-10-1v15c3-2 7-2 10 1 3-3 7-3 10-1V5c-3-2-7-2-10 1v15M5 9h3m-3 4h3m8-4h3m-3 4h3',
 shield:'M12 3 3 7v6c0 5 9 9 9 9s9-4 9-9V7Zm-4 9 3 3 5-6',pencil:'M4 16 16 4c3-3 6 0 3 3L7 19l-4 2Zm10-10 4 4M3 21h17',coin:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 4v10m3-8h-5c-3 0-3 3 0 3h4c3 0 3 3 0 3H9',
 cloud:'M6 18c-6 0-6-8-1-9 0-7 11-8 13-1 7-1 8 10 1 10Zm3-6h.1m5.9 0h.1m-6 3q3 2 6 0',save:'M5 3h12l4 4v14H3V3Zm3 0v6h8V3M7 21v-7h10v7',link:'m10 14 4-4m-6 6-2 2c-5 4-9-2-5-6l5-5c2-2 4-2 6 0m0 10c2 2 4 2 6 0l5-5c4-4-1-9-5-5l-2 2',
 check:'M4 12 9 17 20 6',close:'m6 6 12 12M18 6 6 18',ticket:'M3 5h18v4c-5 0-5 6 0 6v4H3v-4c5 0 5-6 0-6Zm9 3v1m0 3v1m0 3v1',flag:'M5 22V3c5-3 9 3 15 0v10c-6 3-10-3-15 0',
 smile:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 9h.1m7.9 0h.1M8 14q4 5 8 0',mail:'M3 6h18v14H3Zm0 0 9 8 9-8',bow:'M12 12C2-2-1 22 12 12c13-14 16 10 0 0m0 0-3 9m3-9 3 9',sprout:'M12 21V10C2 10 1 2 3 3c7-1 9 4 9 7 0-6 6-8 10-7 0 7-5 10-10 10'
};
fs.mkdirSync('apps/miniapp/assets/ui/dark',{recursive:true});
for(const dark of [false,true])for(const [name,d] of Object.entries(paths)){
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${dark?'#F3D8AD':'#74543F'}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
 fs.writeFileSync(`apps/miniapp/assets/ui/${dark?'dark/':''}${name}.svg`,svg);
}
console.log(`Original UI artwork: ${Object.keys(paths).length} motifs, two themes`);
