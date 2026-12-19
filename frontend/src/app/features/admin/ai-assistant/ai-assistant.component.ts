import { Component } from '@angular/core';
import { AdminService, AiAnswer } from '../../../core/services/admin.service';

interface ChatEntry {
  question: string;
  result?: AiAnswer;
  error?: string;
}

@Component({
  selector: 'app-ai-assistant',
  template: `
    <div class="ai-page">
      <div class="page-heading">
        <div class="heading-icon"><mat-icon>smart_toy</mat-icon></div>
        <div>
          <h1>Assistant IA</h1>
          <p>Posez une question en français sur l'activité de Sney3i.</p>
        </div>
      </div>

      <mat-card class="chat-card">
        <mat-card-content>
          <div class="intro" *ngIf="messages.length === 0">
            <h2>Que souhaitez-vous savoir ?</h2>
            <p>L'assistant interroge uniquement les données analytiques autorisées.</p>
            <div class="suggestions">
              <button mat-stroked-button type="button" *ngFor="let suggestion of suggestions"
                      (click)="ask(suggestion)" [disabled]="loading">{{ suggestion }}</button>
            </div>
          </div>

          <div class="conversation" *ngIf="messages.length > 0" aria-live="polite">
            <div class="exchange" *ngFor="let entry of messages">
              <div class="question">{{ entry.question }}</div>
              <div class="response" *ngIf="entry.result as result">
                <div class="answer"><mat-icon>smart_toy</mat-icon><span>{{ result.answer }}</span></div>
                <div class="table-wrap" *ngIf="result.rows.length > 1 || result.columns.length > 1">
                  <table>
                    <thead><tr><th *ngFor="let column of result.columns">{{ column }}</th></tr></thead>
                    <tbody><tr *ngFor="let row of result.rows"><td *ngFor="let column of result.columns">{{ row[column] ?? '—' }}</td></tr></tbody>
                  </table>
                </div>
                <p class="truncated" *ngIf="result.truncated">Seules les 50 premières lignes sont affichées.</p>
                <details *ngIf="result.sql"><summary>Voir la requête SQL validée</summary><pre>{{ result.sql }}</pre></details>
              </div>
              <div class="response error" *ngIf="entry.error">{{ entry.error }}</div>
            </div>
          </div>

          <div class="loading" *ngIf="loading"><mat-spinner diameter="24"></mat-spinner><span>Analyse en cours…</span></div>
          <form class="ask-form" (ngSubmit)="send()">
            <mat-form-field appearance="outline">
              <mat-label>Votre question</mat-label>
              <input matInput name="question" [(ngModel)]="question" maxlength="500"
                     placeholder="Ex. Combien de demandes ont été acceptées ?" [disabled]="loading" autocomplete="off">
            </mat-form-field>
            <button mat-raised-button color="primary" type="submit" [disabled]="loading || !question.trim()">
              <mat-icon>send</mat-icon> Envoyer
            </button>
          </form>
        </mat-card-content>
      </mat-card>
    </div>
  `,
  styleUrls: ['./ai-assistant.component.scss']
})
export class AiAssistantComponent {
  readonly suggestions = [
    'Quels sont les cinq prestataires les mieux notés ?',
    'Combien de demandes de service ont été acceptées ?',
    'Quelle est la catégorie de services la plus populaire ?',
    'Combien de prestataires sont inscrits dans chaque gouvernorat ?',
    'Combien de signalements sont en attente de traitement ?'
  ];
  question = '';
  loading = false;
  messages: ChatEntry[] = [];

  constructor(private readonly adminService: AdminService) {}

  ask(suggestion: string): void {
    this.question = suggestion;
    this.send();
  }

  send(): void {
    const question = this.question.trim();
    if (!question || this.loading) return;
    this.question = '';
    this.loading = true;
    const entry: ChatEntry = { question };
    this.messages.push(entry);
    this.adminService.askAi(question).subscribe({
      next: result => { entry.result = result; this.loading = false; },
      error: error => {
        entry.error = error.status === 503
          ? 'Le service IA ou sa connexion aux données est indisponible. Vérifiez la configuration du serveur.'
          : error.status === 429
            ? 'Le service IA reçoit trop de demandes. Attendez un instant, puis réessayez.'
          : error.status === 422
            ? 'Cette demande ne peut pas être exécutée sur les données autorisées. Reformulez votre question.'
            : 'Une erreur est survenue. Réessayez dans un instant.';
        this.loading = false;
      }
    });
  }
}
