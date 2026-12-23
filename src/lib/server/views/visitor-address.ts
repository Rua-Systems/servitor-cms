const IPV4_MAPPED = /^::ffff:([0-9]{1,3}(?:\.[0-9]{1,3}){3})$/i;

const NETWORK_GROUPS = 4;

const ADDRESS_GROUPS = 8;

export function visitorAddress(ip: string): string {
	const address = ip.trim().toLowerCase();
	const mapped = IPV4_MAPPED.exec(address);

	if (mapped !== null) {
		return mapped[1];
	}

	if (!address.includes(':')) {
		return address;
	}

	const [head, tail] = address.split('%')[0].split('::');
	const leading = head.split(':').filter((group) => group !== '');
	let groups = leading;

	if (tail !== undefined) {
		const trailing = tail.split(':').filter((group) => group !== '');
		const missing = Math.max(0, ADDRESS_GROUPS - leading.length - trailing.length);

		groups = [...leading, ...Array.from({ length: missing }, () => '0'), ...trailing];
	}

	return groups
		.slice(0, NETWORK_GROUPS)
		.map((group) => group.replace(/^0+(?=.)/, ''))
		.join(':');
}
