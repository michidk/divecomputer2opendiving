const connect = document.querySelector('#connect');
const retry = document.querySelector('#retry');
const discard = document.querySelector('#discard');
const status = document.querySelector('#status');
const report = message => { status.textContent = message; };
let pending;

if (!window.isSecureContext || !navigator.bluetooth?.requestDevice) {
  report('Web Bluetooth is unavailable. Use a supported browser such as Chrome or Edge over HTTPS or localhost.');
} else {
  prepare().catch(() => report('Could not load the downloader. Check the Wasm assets and reload this page.'));
}

async function prepare() {
  const bindings = await import('./pkg/divecomputer_wasm.js');
  await bindings.default();
  const service = bindings.shearwaterServiceUuid();
  const filters = [
    { services: [service] },
    ...['Predator', 'Petrel', 'NERD', 'Perdix', 'Teric', 'Peregrine', 'Tern'].map(namePrefix => ({ namePrefix })),
  ];
  report('Ready to connect.');
  connect.disabled = false;

  connect.addEventListener('click', async () => {
    connect.disabled = true;
    let device;
    try {
      device = await navigator.bluetooth.requestDevice({ filters, optionalServices: [service] });
      let downloaded = 0;
      report(`Connecting to ${device.name || 'your dive computer'}…`);
      let result;
      try {
        result = await bindings.downloadShearwater(device, null, () => report(`Downloaded ${++downloaded} dives…`));
      } finally {
        if (device.gatt?.connected) device.gatt.disconnect();
      }
      const parsed = result.dives.filter(dive => dive.dive);
      const unreadable = result.dives.length - parsed.length;
      if (!parsed.length) {
        report(unreadable ? `Could not decode ${unreadable} dives. Nothing was imported.` : 'No dives were found.');
        return;
      }
      pending = {
        text: bindings.exportDeviceDiveJson(parsed.map(dive => dive.data), { ...result, family: 'shearwater' }),
        unreadable,
      };
      await upload();
    } catch (error) {
      report(!device && error.name === 'NotFoundError'
        ? 'No computer selected. Put it in upload mode and try again.'
        : `Sync failed: ${error.message}`);
    } finally {
      connect.disabled = Boolean(pending);
    }
  });

  retry.addEventListener('click', upload);
  discard.addEventListener('click', () => {
    pending = undefined;
    retry.hidden = true;
    discard.hidden = true;
    connect.disabled = false;
    report('Download discarded from this tab. Check OpenDiving if the previous upload may have succeeded.');
  });
}

async function upload() {
  if (!pending) return;
  retry.hidden = true;
  discard.hidden = true;
  report('Importing dives into OpenDiving…');
  try {
    const response = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: pending.text,
    });
    if (!response.headers.get('Content-Type')?.includes('application/json')) {
      throw new Error('The bridge did not return an import result. Your Hodor session may have expired.');
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    const summary = Object.entries(result.outcomes).map(([outcome, count]) => `${count} ${outcome}`).join(', ');
    const warnings = [...result.refused];
    if (pending.unreadable) warnings.push(`${pending.unreadable} dives could not be decoded and were not uploaded.`);
    report([summary ? `OpenDiving: ${summary}.` : 'OpenDiving did not report any imported dives.', ...warnings].join('\n'));
    pending = undefined;
    connect.disabled = false;
  } catch (error) {
    report(`${error.message} Retry the upload without reconnecting your computer.`);
    retry.hidden = false;
    discard.hidden = false;
  }
}
