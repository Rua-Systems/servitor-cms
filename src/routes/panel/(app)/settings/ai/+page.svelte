<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import PasswordInput from '#lib/components/password-input.svelte';
	import * as Alert from '#lib/components/ui/alert/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { reauthenticationMessage } from '#lib/i18n/auth-messages.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const statusMessage = $derived.by(() => {
		if (!form || !('result' in form)) {
			return null;
		}

		if (form.result === 'updated') {
			return m.ai_saved();
		}

		return m.settings_unchanged();
	});

	const errorMessage = $derived.by(() => {
		if (!form || !('error' in form)) {
			return null;
		}

		if (form.error === 'key_required') {
			return m.ai_error_key_required();
		}

		if (form.error === 'invalid_input') {
			return m.ai_error_invalid();
		}

		return reauthenticationMessage(form.error);
	});

	const keyHint = $derived.by(() => {
		if (data.ai.hasKey) {
			return m.ai_key_hint_set();
		}

		return m.ai_key_hint_none();
	});
</script>

<svelte:head>
	<title>{m.settings_ai_title()} · {m.app_name()}</title>
</svelte:head>
<Card.Root>
	<Card.Header>
		<Card.Title>
			<h1 class="text-xl font-semibold">{m.settings_ai_title()}</h1>
		</Card.Title>
		<Card.Description>{m.ai_description()}</Card.Description>
	</Card.Header>
	<Card.Content class="grid gap-6">
		<Alert.Root>
			<Alert.Description>{m.ai_privacy()}</Alert.Description>
		</Alert.Root>
		{#if statusMessage}
			<Alert.Root data-testid="ai-settings-status">
				<Alert.Description>{statusMessage}</Alert.Description>
			</Alert.Root>
		{/if}
		{#if errorMessage}
			<Alert.Root variant="destructive">
				<Alert.Description>{errorMessage}</Alert.Description>
			</Alert.Root>
		{/if}
		<form method="POST" class="grid max-w-xl gap-6" use:enhance>
			<label class="flex items-start gap-3 text-sm">
				<input
					type="checkbox"
					name="enabled"
					checked={data.ai.enabled}
					class="mt-0.5 size-4 accent-primary"
				/>
				<span class="font-medium">{m.ai_enabled()}</span>
			</label>
			<div class="grid gap-2">
				<Label for="ai-key">{m.ai_key()}</Label>
				<PasswordInput
					id="ai-key"
					name="apiKey"
					toggleLabel={m.ai_show_key()}
					autocomplete="off"
					spellcheck={false}
					maxlength={data.limits.apiKey}
				/>
				<p class="text-sm text-muted-foreground">{keyHint}</p>
			</div>
			{#if data.ai.hasKey}
				<label class="flex items-start gap-3 text-sm">
					<input type="checkbox" name="removeKey" class="mt-0.5 size-4 accent-primary" />
					<span class="font-medium">{m.ai_remove_key()}</span>
				</label>
			{/if}
			<div class="grid gap-2">
				<Label for="ai-model">{m.ai_model()}</Label>
				<Input
					id="ai-model"
					name="model"
					maxlength={64}
					required
					spellcheck={false}
					value={data.ai.model}
				/>
				<p class="text-sm text-muted-foreground">{m.ai_model_hint()}</p>
			</div>
			<fieldset class="grid gap-4 rounded-2xl border p-4">
				<legend class="px-1 text-sm font-medium">{m.settings_confirm_title()}</legend>
				<div class="grid gap-2">
					<Label for="ai-password">{m.common_password()}</Label>
					<PasswordInput
						id="ai-password"
						name="password"
						autocomplete="current-password"
						maxlength={1024}
						required
					/>
					<p class="text-sm text-muted-foreground">{m.reauth_password_hint()}</p>
				</div>
				{#if data.actorTwoFactorEnabled}
					<div class="grid gap-2">
						<Label for="ai-code">{m.common_authentication_code()}</Label>
						<Input
							id="ai-code"
							name="totpCode"
							inputmode="numeric"
							autocomplete="one-time-code"
							maxlength={16}
							required
						/>
					</div>
				{/if}
			</fieldset>
			<div class="flex flex-wrap items-center gap-3">
				<Button type="submit">{m.settings_submit()}</Button>
				<Button variant="outline" href={resolve('panel/settings')}>{m.ai_back()}</Button>
			</div>
		</form>
	</Card.Content>
</Card.Root>
