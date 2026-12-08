import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { resetTokenSchema } from "@/lib/auth-flow";
import { resetPassword } from "../actions";
import { AuthForm, PasswordFields } from "../form";

export const metadata: Metadata = { title: "Redefinir senha" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const params = await searchParams;
  const token = resetTokenSchema.safeParse(params.token);
  if (!token.success || params.error) redirect("/recuperar");

  return (
    <>
      <h1>Escolha uma nova senha</h1>
      <p className="access-description">Suas sessões serão encerradas após a alteração.</p>
      <AuthForm action={resetPassword} label="Salvar nova senha">
        <input type="hidden" name="token" value={token.data} />
        <PasswordFields />
      </AuthForm>
    </>
  );
}
