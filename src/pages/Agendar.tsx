import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { ArrowLeft, User, Calendar as CalendarIcon, Clock, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { format, addDays, setHours, setMinutes, isBefore, startOfDay, getDay } from "date-fns";
import { ptBR } from "date-fns/locale";

interface Profissional {
  id: string;
  nome: string;
  especialidade: string;
}

interface Disponibilidade {
  hora_inicio: string;
  hora_fim: string;
}

export default function Agendar() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [profissionais, setProfissionais] = useState<Profissional[]>([]);
  const [selectedProfissional, setSelectedProfissional] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [disponibilidade, setDisponibilidade] = useState<Disponibilidade | null>(null);
  const [horariosOcupados, setHorariosOcupados] = useState<string[]>([]);
  const [loadingDisponibilidade, setLoadingDisponibilidade] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchProfissionais();
  }, []);

  useEffect(() => {
    if (selectedProfissional && selectedDate) {
      fetchDisponibilidadeEAgendamentos();
    } else {
      setDisponibilidade(null);
      setHorariosOcupados([]);
    }
    setSelectedTime(null);
  }, [selectedProfissional, selectedDate]);

  const fetchProfissionais = async () => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, nome, especialidade")
        .eq("role", "PROFISSIONAL");

      if (error) throw error;

      setProfissionais(data || []);
    } catch (error: any) {
      toast.error(error.message || "Erro ao carregar profissionais");
    } finally {
      setLoading(false);
    }
  };

  const fetchDisponibilidadeEAgendamentos = async () => {
    if (!selectedProfissional || !selectedDate) return;

    setLoadingDisponibilidade(true);

    try {
      // Dia da semana (0 = Domingo, 1 = Segunda, etc.)
      const diaSemana = getDay(selectedDate);

      // Buscar disponibilidade do médico para esse dia
      const { data: dispData, error: dispError } = await supabase
        .from("disponibilidade")
        .select("hora_inicio, hora_fim")
        .eq("profissional_id", selectedProfissional)
        .eq("dia_semana", diaSemana)
        .eq("ativo", true)
        .maybeSingle();

      if (dispError) throw dispError;

      setDisponibilidade(dispData);

      // Buscar agendamentos já feitos para esse dia
      const inicioDia = startOfDay(selectedDate);
      const fimDia = addDays(inicioDia, 1);

      const { data: agendData, error: agendError } = await supabase
        .from("agendamentos")
        .select("data_hora")
        .eq("profissional_id", selectedProfissional)
        .gte("data_hora", inicioDia.toISOString())
        .lt("data_hora", fimDia.toISOString())
        .neq("status", "CANCELADO");

      if (agendError) throw agendError;

      // Extrair os horários já ocupados
      const ocupados = (agendData || []).map((a) => {
        const date = new Date(a.data_hora);
        return format(date, "HH:mm");
      });

      setHorariosOcupados(ocupados);
    } catch (error: any) {
      toast.error(error.message || "Erro ao verificar disponibilidade");
    } finally {
      setLoadingDisponibilidade(false);
    }
  };

  const generateTimeSlots = () => {
    if (!disponibilidade) return [];

    const slots: string[] = [];
    const [horaInicio, minInicio] = disponibilidade.hora_inicio.split(":").map(Number);
    const [horaFim, minFim] = disponibilidade.hora_fim.split(":").map(Number);

    const inicioMinutos = horaInicio * 60 + minInicio;
    const fimMinutos = horaFim * 60 + minFim;

    for (let minutos = inicioMinutos; minutos < fimMinutos; minutos += 30) {
      const h = Math.floor(minutos / 60);
      const m = minutos % 60;
      const slot = `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;
      
      // Filtrar horários já ocupados
      if (!horariosOcupados.includes(slot)) {
        slots.push(slot);
      }
    }

    return slots;
  };

  const handleAgendar = async () => {
    if (!selectedProfissional || !selectedDate || !selectedTime || !user) {
      toast.error("Preencha todos os campos");
      return;
    }

    setIsSubmitting(true);

    try {
      const [hours, minutes] = selectedTime.split(":").map(Number);
      const dataHora = setMinutes(setHours(selectedDate, hours), minutes);

      const { error } = await supabase.from("agendamentos").insert({
        paciente_id: user.id,
        profissional_id: selectedProfissional,
        data_hora: dataHora.toISOString(),
        status: "AGENDADO",
      });

      if (error) throw error;

      toast.success("Consulta agendada com sucesso!");
      navigate("/dashboard");
    } catch (error: any) {
      toast.error(error.message || "Erro ao agendar consulta");
    } finally {
      setIsSubmitting(false);
    }
  };

  const timeSlots = generateTimeSlots();

  return (
    <div className="min-h-screen bg-gradient-soft">
      <header className="border-b bg-card/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-4">
          <Button variant="ghost" onClick={() => navigate("/dashboard")}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Voltar
          </Button>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-4xl">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">Agendar Consulta</h1>
          <p className="text-muted-foreground">Escolha um profissional e um horário</p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="h-5 w-5 text-primary" />
                Escolha o Profissional
              </CardTitle>
              <CardDescription>Selecione quem irá atendê-lo</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {loading ? (
                [...Array(3)].map((_, i) => (
                  <div key={i} className="h-16 bg-muted rounded animate-pulse" />
                ))
              ) : profissionais.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  Nenhum profissional disponível
                </p>
              ) : (
                profissionais.map((prof) => (
                  <Button
                    key={prof.id}
                    variant={selectedProfissional === prof.id ? "default" : "outline"}
                    className="w-full justify-start h-auto py-3"
                    onClick={() => setSelectedProfissional(prof.id)}
                  >
                    <div className="text-left">
                      <div className="font-semibold">{prof.nome}</div>
                      <div className="text-xs opacity-80">{prof.especialidade || "Profissional de Saúde"}</div>
                    </div>
                  </Button>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarIcon className="h-5 w-5 text-primary" />
                Escolha a Data
              </CardTitle>
              <CardDescription>Selecione um dia</CardDescription>
            </CardHeader>
            <CardContent>
              <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={setSelectedDate}
                disabled={(date) =>
                  isBefore(startOfDay(date), startOfDay(new Date())) ||
                  date > addDays(new Date(), 60)
                }
                locale={ptBR}
                className="rounded-md border"
              />
            </CardContent>
          </Card>

          {selectedDate && selectedProfissional && (
            <Card className="shadow-soft md:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="h-5 w-5 text-primary" />
                  Escolha o Horário
                </CardTitle>
                <CardDescription>
                  Horários disponíveis para {format(selectedDate, "dd 'de' MMMM", { locale: ptBR })}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {loadingDisponibilidade ? (
                  <div className="flex items-center justify-center py-8">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
                  </div>
                ) : !disponibilidade ? (
                  <div className="flex flex-col items-center justify-center py-8 text-center">
                    <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
                    <p className="text-muted-foreground">
                      O profissional não atende neste dia da semana.
                    </p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Por favor, selecione outra data.
                    </p>
                  </div>
                ) : timeSlots.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-8 text-center">
                    <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
                    <p className="text-muted-foreground">
                      Todos os horários deste dia já estão ocupados.
                    </p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Por favor, selecione outra data.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
                    {timeSlots.map((time) => (
                      <Button
                        key={time}
                        variant={selectedTime === time ? "default" : "outline"}
                        size="sm"
                        onClick={() => setSelectedTime(time)}
                      >
                        {time}
                      </Button>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {selectedProfissional && selectedDate && selectedTime && (
          <div className="mt-6 flex justify-end">
            <Button
              size="lg"
              onClick={handleAgendar}
              disabled={isSubmitting}
              className="shadow-hover"
            >
              {isSubmitting ? "Agendando..." : "Confirmar Agendamento"}
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}
