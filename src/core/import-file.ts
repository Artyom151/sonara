export interface ImportedRecording {
  title: string;
  artist: string;
  duration: number;
}

function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (ch === ',' || ch === '\n')) {
      row.push(value.trim());
      value = '';
      if (ch === '\n') { rows.push(row); row = []; }
    } else value += ch;
  }
  if (quoted) throw new Error('Unclosed CSV field');
  if (row.length || value) rows.push([...row, value.trim()]);
  return rows;
}

export function readRecordings(text: string): ImportedRecording[] {
  const input = text.trim();
  if (input.startsWith('{') || input.startsWith('[')) {
    const data = JSON.parse(input);
    // Spotify's account-data export can contain several playlists per file.
    const lists: { items?: unknown }[] = Array.isArray(data?.playlists) ? data.playlists : Array.isArray(data?.items) ? [data] : [];
    return lists.flatMap((list) => Array.isArray(list?.items) ? list.items : []).flatMap((item: { track?: { trackName?: unknown; artistName?: unknown } } | null) => {
      const track = item?.track;
      return typeof track?.trackName === 'string' && typeof track?.artistName === 'string'
        ? [{ title: track.trackName.trim(), artist: track.artistName.trim(), duration: 0 }]
        : [];
    }).filter((track) => track.title && track.artist);
  }
  const [header = [], ...rows] = csvRows(input);
  const columns = header.map((cell) => cell.toLowerCase().replace(/[^a-z]/g, ''));
  const column = (...names: string[]) => columns.findIndex((value) => names.includes(value));
  const title = column('trackname', 'track', 'title', 'name');
  const artist = column('artistnames', 'artistname', 'artist', 'artists');
  const duration = column('durationms');
  return rows.flatMap((row) => row[title] && row[artist] ? [{
    title: row[title],
    artist: row[artist],
    duration: Math.max(0, Number(row[duration]) || 0) / 1000,
  }] : []);
}
