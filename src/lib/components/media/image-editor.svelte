<script lang="ts">
	import FlipHorizontal from '@lucide/svelte/icons/flip-horizontal';
	import FlipVertical from '@lucide/svelte/icons/flip-vertical';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import RotateCw from '@lucide/svelte/icons/rotate-cw';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import {
		MEDIA_EDIT_LIMITS,
		MEDIA_EDIT_MIN_CROP,
		type MediaEditRotation
	} from '#lib/constants/media.ts';
	import {
		anchoredCrop,
		clampCrop,
		croppedSize,
		fitCropToRatio,
		isWholeImage,
		mirrorCrop,
		moveCrop,
		oppositeCorner,
		turnCrop,
		turnedSize,
		turnRotation,
		WHOLE_IMAGE
	} from '#lib/content/image-edit-geometry.ts';
	import { mediaUrl } from '#lib/content/media-urls.ts';
	import type {
		CropBox,
		CropHandle,
		CropPoint
	} from '#lib/modules/interfaces/media.interfaces.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { cn } from '#lib/utils.ts';
	import type { CropDrag, CropRatio, ImageEditorProps } from './image-editor.interfaces';

	const PERCENT = 100;
	const ADJUST_STEP = 0.05;
	const HANDLES: CropHandle[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
	const RATIOS: CropRatio[] = [
		{ id: 'free', label: m.media_editor_ratio_free(), value: null },
		{ id: '1-1', label: '1:1', value: 1 },
		{ id: '4-3', label: '4:3', value: 4 / 3 },
		{ id: '3-2', label: '3:2', value: 3 / 2 },
		{ id: '16-9', label: '16:9', value: 16 / 9 },
		{ id: '3-4', label: '3:4', value: 3 / 4 },
		{ id: '9-16', label: '9:16', value: 9 / 16 }
	];

	let { id, width, height, saving, cancelHref }: ImageEditorProps = $props();

	let rotation: MediaEditRotation = $state(0);
	let flipHorizontal = $state(false);
	let flipVertical = $state(false);
	let crop: CropBox = $state(WHOLE_IMAGE);
	let ratio: CropRatio = $state(RATIOS[0]);
	let brightness = $state(1);
	let contrast = $state(1);
	let saturation = $state(1);
	let grayscale = $state(false);
	let stage: HTMLDivElement | null = $state(null);
	let drag: CropDrag | null = $state(null);

	const turned = $derived(turnedSize({ width, height }, rotation));
	const quarterTurned = $derived(turned.width !== width || turned.height !== height);
	const result = $derived(croppedSize(turned, crop));
	const cropped = $derived(!isWholeImage(crop));

	const unchanged = $derived(
		rotation === 0 &&
			!flipHorizontal &&
			!flipVertical &&
			!cropped &&
			brightness === 1 &&
			contrast === 1 &&
			saturation === 1 &&
			!grayscale
	);

	const imageWidth = $derived.by(() => {
		if (quarterTurned) {
			return `${(turned.height / turned.width) * PERCENT}%`;
		}

		return '100%';
	});

	const imageHeight = $derived.by(() => {
		if (quarterTurned) {
			return `${(turned.width / turned.height) * PERCENT}%`;
		}

		return '100%';
	});

	const imageTransform = $derived(
		`translate(-50%, -50%) rotate(${rotation}deg) scale(${sign(flipHorizontal)}, ${sign(flipVertical)})`
	);

	const imageFilter = $derived(
		`brightness(${brightness}) saturate(${saturation}) contrast(${contrast}) grayscale(${Number(grayscale)})`
	);

	function sign(flipped: boolean): number {
		if (flipped) {
			return -1;
		}

		return 1;
	}

	function percent(value: number): string {
		return `${value * PERCENT}%`;
	}

	function rounded(value: number): string {
		return String(Math.round(value * PERCENT * 10) / 10);
	}

	function turn(clockwise: boolean): void {
		rotation = turnRotation(rotation, clockwise);
		crop = turnCrop(crop, clockwise);
		ratio = RATIOS[0];
	}

	function mirror(horizontal: boolean): void {
		if (horizontal !== quarterTurned) {
			flipHorizontal = !flipHorizontal;
		} else {
			flipVertical = !flipVertical;
		}

		crop = mirrorCrop(crop, horizontal);
	}

	function chooseRatio(next: CropRatio): void {
		ratio = next;
		crop = fitCropToRatio(crop, turned, next.value);
	}

	function wholeImage(): void {
		ratio = RATIOS[0];
		crop = WHOLE_IMAGE;
	}

	function reset(): void {
		rotation = 0;
		flipHorizontal = false;
		flipVertical = false;
		brightness = 1;
		contrast = 1;
		saturation = 1;
		grayscale = false;
		wholeImage();
	}

	function setCropField(field: keyof CropBox, event: Event): void {
		if (!(event.currentTarget instanceof HTMLInputElement)) {
			return;
		}

		const value = Number(event.currentTarget.value) / PERCENT;

		if (!Number.isFinite(value)) {
			return;
		}

		ratio = RATIOS[0];
		crop = clampCrop({ ...crop, [field]: value });
	}

	function pointOf(event: PointerEvent): CropPoint | null {
		if (stage === null) {
			return null;
		}

		const box = stage.getBoundingClientRect();

		if (box.width === 0 || box.height === 0) {
			return null;
		}

		return {
			x: Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)),
			y: Math.min(1, Math.max(0, (event.clientY - box.top) / box.height))
		};
	}

	function capture(event: PointerEvent): void {
		if (event.currentTarget instanceof Element) {
			event.currentTarget.setPointerCapture(event.pointerId);
		}

		event.preventDefault();
		event.stopPropagation();
	}

	function startDraw(event: PointerEvent): void {
		const point = pointOf(event);

		if (point === null) {
			return;
		}

		capture(event);
		drag = { kind: 'draw', anchor: point };
	}

	function startMove(event: PointerEvent): void {
		const point = pointOf(event);

		if (point === null) {
			return;
		}

		capture(event);
		drag = { kind: 'move', origin: point, start: crop };
	}

	function startResize(event: PointerEvent, handle: CropHandle): void {
		capture(event);
		drag = { kind: 'resize', anchor: oppositeCorner(crop, handle), handle };
	}

	function moveDrag(event: PointerEvent): void {
		const point = pointOf(event);

		if (drag === null || point === null) {
			return;
		}

		if (drag.kind === 'move') {
			crop = moveCrop(drag.start, point.x - drag.origin.x, point.y - drag.origin.y);

			return;
		}

		const distance = Math.abs(point.x - drag.anchor.x) + Math.abs(point.y - drag.anchor.y);

		if (drag.kind === 'draw' && distance < MEDIA_EDIT_MIN_CROP) {
			return;
		}

		crop = anchoredCrop(drag.anchor, point, turned, ratio.value);
	}

	function endDrag(): void {
		drag = null;
	}
</script>

<div class="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
	<div class="grid gap-3 lg:sticky lg:top-6">
		<div class="flex justify-center rounded-2xl border bg-muted p-3">
			<div
				bind:this={stage}
				role="img"
				aria-label={m.media_editor_preview()}
				class="relative max-h-[70vh] w-full touch-none overflow-hidden select-none"
				style:aspect-ratio={`${turned.width} / ${turned.height}`}
				style:max-width={`calc(70vh * ${turned.width / turned.height})`}
				data-testid="image-editor-stage"
				onpointerdown={startDraw}
				onpointermove={moveDrag}
				onpointerup={endDrag}
				onpointercancel={endDrag}
			>
				<img
					src={mediaUrl(id, '1600')}
					alt=""
					draggable="false"
					class="pointer-events-none absolute top-1/2 left-1/2 max-w-none"
					style:width={imageWidth}
					style:height={imageHeight}
					style:transform={imageTransform}
					style:filter={imageFilter}
				/>
				<div
					class={cn(
						'absolute cursor-move border-2 border-white shadow-[0_0_0_9999px_rgb(0_0_0/0.55)]',
						!cropped && 'pointer-events-none border-transparent shadow-none'
					)}
					style:left={percent(crop.left)}
					style:top={percent(crop.top)}
					style:width={percent(crop.width)}
					style:height={percent(crop.height)}
					role="presentation"
					data-testid="image-editor-crop"
					onpointerdown={startMove}
				>
					{#each HANDLES as handle (handle)}
						<span
							role="presentation"
							class={cn(
								'pointer-events-auto absolute size-4 rounded-full border-2 border-white bg-primary',
								handle === 'top-left' && '-top-2 -left-2 cursor-nwse-resize',
								handle === 'top-right' && '-top-2 -right-2 cursor-nesw-resize',
								handle === 'bottom-left' && '-bottom-2 -left-2 cursor-nesw-resize',
								handle === 'bottom-right' && '-right-2 -bottom-2 cursor-nwse-resize'
							)}
							onpointerdown={(event) => startResize(event, handle)}
						></span>
					{/each}
				</div>
			</div>
		</div>
		<p class="text-sm text-muted-foreground" data-testid="image-editor-result">
			{m.media_editor_result({ width: String(result.width), height: String(result.height) })}
		</p>
	</div>
	<div class="grid gap-4">
		<Card.Root>
			<Card.Header>
				<Card.Title>{m.media_editor_turn()}</Card.Title>
			</Card.Header>
			<Card.Content class="flex flex-wrap gap-2">
				<Button type="button" variant="outline" onclick={() => turn(false)}>
					<RotateCcw />
					{m.media_editor_rotate_left()}
				</Button>
				<Button type="button" variant="outline" onclick={() => turn(true)}>
					<RotateCw />
					{m.media_editor_rotate_right()}
				</Button>
				<Button type="button" variant="outline" onclick={() => mirror(true)}>
					<FlipHorizontal />
					{m.media_editor_flip_horizontal()}
				</Button>
				<Button type="button" variant="outline" onclick={() => mirror(false)}>
					<FlipVertical />
					{m.media_editor_flip_vertical()}
				</Button>
			</Card.Content>
		</Card.Root>
		<Card.Root>
			<Card.Header>
				<Card.Title>{m.media_editor_crop()}</Card.Title>
				<Card.Description>{m.media_editor_crop_hint()}</Card.Description>
			</Card.Header>
			<Card.Content class="grid gap-4">
				<div class="flex flex-wrap gap-2" role="group" aria-label={m.media_editor_ratio()}>
					{#each RATIOS as option (option.id)}
						<Button
							type="button"
							size="sm"
							variant="outline"
							class={cn(ratio.id === option.id && 'border-primary bg-muted')}
							aria-pressed={ratio.id === option.id}
							onclick={() => chooseRatio(option)}
						>
							{option.label}
						</Button>
					{/each}
					<Button type="button" size="sm" variant="ghost" onclick={wholeImage}>
						{m.media_editor_ratio_original()}
					</Button>
				</div>
				<div class="grid grid-cols-2 gap-3">
					<div class="grid gap-2">
						<Label for="crop-left">{m.media_editor_crop_left()}</Label>
						<Input
							id="crop-left"
							type="number"
							min="0"
							max="100"
							step="0.1"
							value={rounded(crop.left)}
							onchange={(event) => setCropField('left', event)}
						/>
					</div>
					<div class="grid gap-2">
						<Label for="crop-top">{m.media_editor_crop_top()}</Label>
						<Input
							id="crop-top"
							type="number"
							min="0"
							max="100"
							step="0.1"
							value={rounded(crop.top)}
							onchange={(event) => setCropField('top', event)}
						/>
					</div>
					<div class="grid gap-2">
						<Label for="crop-width">{m.media_editor_crop_width()}</Label>
						<Input
							id="crop-width"
							type="number"
							min="2"
							max="100"
							step="0.1"
							value={rounded(crop.width)}
							onchange={(event) => setCropField('width', event)}
						/>
					</div>
					<div class="grid gap-2">
						<Label for="crop-height">{m.media_editor_crop_height()}</Label>
						<Input
							id="crop-height"
							type="number"
							min="2"
							max="100"
							step="0.1"
							value={rounded(crop.height)}
							onchange={(event) => setCropField('height', event)}
						/>
					</div>
				</div>
			</Card.Content>
		</Card.Root>
		<Card.Root>
			<Card.Header>
				<Card.Title>{m.media_editor_adjust()}</Card.Title>
			</Card.Header>
			<Card.Content class="grid gap-4">
				<div class="grid gap-2">
					<Label for="edit-brightness">{m.media_editor_brightness()}</Label>
					<input
						id="edit-brightness"
						name="brightness"
						type="range"
						min={MEDIA_EDIT_LIMITS.brightness.min}
						max={MEDIA_EDIT_LIMITS.brightness.max}
						step={ADJUST_STEP}
						bind:value={brightness}
						class="w-full accent-primary"
					/>
				</div>
				<div class="grid gap-2">
					<Label for="edit-contrast">{m.media_editor_contrast()}</Label>
					<input
						id="edit-contrast"
						name="contrast"
						type="range"
						min={MEDIA_EDIT_LIMITS.contrast.min}
						max={MEDIA_EDIT_LIMITS.contrast.max}
						step={ADJUST_STEP}
						bind:value={contrast}
						class="w-full accent-primary"
					/>
				</div>
				<div class="grid gap-2">
					<Label for="edit-saturation">{m.media_editor_saturation()}</Label>
					<input
						id="edit-saturation"
						name="saturation"
						type="range"
						min={MEDIA_EDIT_LIMITS.saturation.min}
						max={MEDIA_EDIT_LIMITS.saturation.max}
						step={ADJUST_STEP}
						bind:value={saturation}
						class="w-full accent-primary"
					/>
				</div>
				<label class="flex items-center gap-2 text-sm">
					<input
						type="checkbox"
						name="grayscale"
						bind:checked={grayscale}
						class="size-4 accent-primary"
					/>
					{m.media_editor_grayscale()}
				</label>
			</Card.Content>
		</Card.Root>
		<input type="hidden" name="rotation" value={rotation} />
		{#if flipHorizontal}
			<input type="hidden" name="flipHorizontal" value="on" />
		{/if}
		{#if flipVertical}
			<input type="hidden" name="flipVertical" value="on" />
		{/if}
		{#if cropped}
			<input type="hidden" name="cropLeft" value={crop.left} />
			<input type="hidden" name="cropTop" value={crop.top} />
			<input type="hidden" name="cropWidth" value={crop.width} />
			<input type="hidden" name="cropHeight" value={crop.height} />
		{/if}
		<div class="flex flex-wrap items-center gap-2">
			<Button type="submit" disabled={saving || unchanged}>
				{#if saving}
					{m.media_editor_saving()}
				{:else}
					{m.media_editor_save()}
				{/if}
			</Button>
			<Button type="button" variant="outline" disabled={unchanged} onclick={reset}>
				{m.media_editor_reset()}
			</Button>
			<Button variant="ghost" href={cancelHref}>{m.common_cancel()}</Button>
		</div>
	</div>
</div>
