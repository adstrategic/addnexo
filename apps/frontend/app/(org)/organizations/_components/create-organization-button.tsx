"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import * as z from "zod";
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldError,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { TimezoneSelect } from "@/features/organization-settings/components/TimezoneSelect";
import { organizationSettingsApi } from "@/features/organization-settings/services/organization-settings.api";
import { authClient } from "@/lib/auth-client";
import { usePeriod } from "@/lib/context/period-context";
import { deviceTimeZone } from "@/lib/date";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const createOrganizationSchema = z.object({
  name: z.string().min(1, "Name is required"),
  timezone: z.string().min(1, "Time zone is required"),
});

type CreateOrganizationForm = z.infer<typeof createOrganizationSchema>;

export function CreateOrganizationButton() {
  const [open, setOpen] = useState(false);
  const form = useForm<CreateOrganizationForm>({
    resolver: zodResolver(createOrganizationSchema),
    defaultValues: { name: "", timezone: deviceTimeZone() },
  });

  const { isSubmitting } = form.formState;
  const { refreshPeriod } = usePeriod();
  const queryClient = useQueryClient();

  async function handleCreateOrganization(data: CreateOrganizationForm) {
    const slug = data.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-");
    const res = await authClient.organization.create({
      name: data.name,
      slug,
    });

    if (res.error) {
      toast.error(
        (res.error as { message?: string })?.message ||
          "Failed to create organization"
      );
    } else if (res.data) {
      form.reset();
      setOpen(false);
      await authClient.organization.setActive({ organizationId: res.data.id });
      try {
        await organizationSettingsApi.updateTimezone(data.timezone);
      } catch {
        // The organization exists: its admin is asked to confirm the zone later.
        toast.error("The time zone could not be saved. Set it in Settings.");
      }
      await Promise.all([refreshPeriod(), queryClient.invalidateQueries()]);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>Create organization</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create organization</DialogTitle>
          <DialogDescription>
            Create a new organization to collaborate with your team.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={form.handleSubmit(handleCreateOrganization)}
          className="space-y-4"
        >
          <FieldGroup>
            <Field>
              <FieldLabel>Name</FieldLabel>
              <Input
                {...form.register("name")}
                placeholder="Acme Inc."
                aria-invalid={!!form.formState.errors.name}
              />
              <FieldError errors={[form.formState.errors.name]} />
            </Field>
            <Controller
              control={form.control}
              name="timezone"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="organization-timezone">
                    Time zone
                  </FieldLabel>
                  <TimezoneSelect
                    id="organization-timezone"
                    value={field.value}
                    onChange={field.onChange}
                    disabled={isSubmitting}
                  />
                  <p className="text-sm text-muted-foreground">
                    Decides the date of your documents and when each month ends.
                  </p>
                </Field>
              )}
            />
          </FieldGroup>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Creating…" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
