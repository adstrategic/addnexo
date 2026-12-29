import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { usePeriod } from "@/lib/context/period-context";
import { handleMutationError } from "@/lib/errors/handle-error";
import {
  organizationSettingsApi,
  organizationSettingsKeys,
  type OrganizationSettings,
} from "../services/organization-settings.api";

export function useOrganizationSettings(enabled = true) {
  return useQuery({
    queryKey: organizationSettingsKeys.all,
    queryFn: () => organizationSettingsApi.get(),
    enabled,
    // The logo preview is a short-lived signed URL: refresh it when the tab regains focus.
    refetchOnWindowFocus: true,
  });
}

function useSettingsMutation<TVariables>(
  mutationFn: (variables: TVariables) => Promise<OrganizationSettings>,
  successMessage: string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (data) => {
      queryClient.setQueryData(organizationSettingsKeys.all, data);
      toast.success(successMessage);
    },
    onError: (err) => handleMutationError(err),
  });
}

export function useUpdateInternalCopyEmails() {
  return useSettingsMutation(
    (emails: string[]) =>
      organizationSettingsApi.updateInternalCopyEmails(emails),
    "Internal copies updated",
  );
}

/** Saves the timezone and moves the whole app to the new "today". */
export function useUpdateTimezone() {
  const { refreshPeriod } = usePeriod();
  return useSettingsMutation(async (timezone: string) => {
    const settings = await organizationSettingsApi.updateTimezone(timezone);
    await refreshPeriod();
    return settings;
  }, "Time zone updated");
}

export function useUploadOrganizationLogo() {
  return useSettingsMutation(
    (file: File) => organizationSettingsApi.uploadLogo(file),
    "Logo updated",
  );
}

export function useDeleteOrganizationLogo() {
  return useSettingsMutation<void>(
    () => organizationSettingsApi.deleteLogo(),
    "Logo removed. Documents will use your initials.",
  );
}
