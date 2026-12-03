// SPDX-License-Identifier: AGPL-3.0-or-later

import {msg} from '@lingui/core/macro';
import type React from 'react';

export const APPLICATION_ICON_DESCRIPTOR = msg({
	message: '{productName} application icon',
	comment: 'Accessible label for the Fluxer application icon.',
});

export const FluxerIconMark = (props: React.SVGProps<SVGSVGElement>) => (
	<svg
		xmlns="http://www.w3.org/2000/svg"
		viewBox="0 0 512 512"
		role="img"
		data-flx="ui.icons.fluxer-icon.img"
		{...props}
	>
		<rect fill="var(--brand-primary)" height={512} rx={256} width={512} data-flx="ui.icons.fluxer-icon.rect" />
		{/* fork: the SoloCrew monogram from fork/macos/AppIcon.icon */}
		<path
			fill="none"
			stroke="var(--brand-primary-fill)"
			strokeWidth={72}
			strokeLinecap="round"
			strokeLinejoin="round"
			transform="translate(256 256) scale(0.6) translate(-512 -512)"
			d="M470 360H355a76 76 0 0 0 0 152h32a76 76 0 0 1 0 152H270m482-304h-58a152 152 0 0 0 0 304h58"
			data-flx="ui.icons.fluxer-icon.path"
		/>
	</svg>
);
