import * as React from 'react';
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from '@react-email/components';
import type { AdminBirthdayDigestPerson } from '../interfaces/email-service.interface';

export interface AdminBirthdayDigestEmailProps {
  recipientFirstName: string;
  today: AdminBirthdayDigestPerson[];
  tomorrow: AdminBirthdayDigestPerson[];
  missedYesterday: AdminBirthdayDigestPerson[];
  loginUrl: string;
  churchName?: string;
}

/**
 * Morning reminder for admins listing birthdays that still need a greeting:
 * today, yesterday's missed ones, and a heads-up for tomorrow. Carries names
 * only: no ages, contact details or dates of birth.
 */
export const AdminBirthdayDigestEmail = ({
  recipientFirstName = 'there',
  today = [],
  tomorrow = [],
  missedYesterday = [],
  loginUrl = '',
  churchName = 'Dove Platform',
}: AdminBirthdayDigestEmailProps) => {
  const previewParts = [
    today.length > 0 ? `${today.length} today` : null,
    missedYesterday.length > 0
      ? `${missedYesterday.length} missed yesterday`
      : null,
    tomorrow.length > 0 ? `${tomorrow.length} tomorrow` : null,
  ].filter(Boolean);

  return (
    <Html>
      <Head />
      <Preview>Birthdays: {previewParts.join(', ')}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Section style={headerSection}>
            <Text style={categoryBadge}>{churchName.toUpperCase()}</Text>
            <Heading style={heading}>Birthday reminders</Heading>
          </Section>

          <Text style={paragraph}>
            Hello <strong>{recipientFirstName}</strong>,
          </Text>
          <Text style={paragraph}>
            These birthdays have not been greeted yet. Please make sure each
            person gets a greeting.
          </Text>

          <PeopleSection
            title="Today"
            note="Please greet these today."
            people={today}
            accent="#2563eb"
          />
          <PeopleSection
            title="Missed yesterday"
            note="It's not too late to send a belated greeting."
            people={missedYesterday}
            accent="#dc2626"
          />
          <PeopleSection
            title="Tomorrow"
            note="Heads-up so you can plan ahead."
            people={tomorrow}
            accent="#64748b"
          />

          <Section style={ctaSection}>
            <Link href={loginUrl} style={ctaButton}>
              Log in to send greetings
            </Link>
          </Section>

          <Hr style={hr} />

          <Text style={footer}>
            This is an automated daily reminder from {churchName}, sent to
            admins each morning when birthdays need a greeting.
          </Text>
        </Container>
      </Body>
    </Html>
  );
};

const PeopleSection = ({
  title,
  note,
  people,
  accent,
}: {
  title: string;
  note: string;
  people: AdminBirthdayDigestPerson[];
  accent: string;
}) => {
  if (people.length === 0) return null;
  return (
    <Section style={{ ...peopleSection, borderLeft: `4px solid ${accent}` }}>
      <Text style={{ ...sectionTitle, color: accent }}>
        {title} ({people.length})
      </Text>
      <Text style={sectionNote}>{note}</Text>
      {people.map((person, index) => (
        <Text key={index} style={personRow}>
          {person.name}
        </Text>
      ))}
    </Section>
  );
};

const main = {
  backgroundColor: '#f8fafc',
  fontFamily:
    '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Ubuntu,sans-serif',
  padding: '40px 0',
};

const container = {
  backgroundColor: '#ffffff',
  margin: '0 auto',
  padding: '36px',
  borderRadius: '12px',
  border: '1px solid #e2e8f0',
  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
  maxWidth: '560px',
};

const headerSection = {
  marginBottom: '24px',
};

const categoryBadge = {
  fontSize: '11px',
  fontWeight: '700',
  letterSpacing: '1px',
  color: '#2563eb',
  margin: '0 0 6px 0',
};

const heading = {
  fontSize: '24px',
  fontWeight: '700',
  color: '#0f172a',
  margin: '0',
  lineHeight: '1.25',
};

const paragraph = {
  margin: '0 0 16px',
  fontSize: '15px',
  lineHeight: '1.5',
  color: '#334155',
};

const peopleSection = {
  backgroundColor: '#f8fafc',
  borderRadius: '6px',
  padding: '12px 16px',
  margin: '0 0 16px',
};

const sectionTitle = {
  fontSize: '14px',
  fontWeight: '700',
  letterSpacing: '0.5px',
  textTransform: 'uppercase' as const,
  margin: '0 0 2px',
};

const sectionNote = {
  fontSize: '13px',
  color: '#64748b',
  margin: '0 0 8px',
};

const personRow = {
  fontSize: '15px',
  color: '#0f172a',
  margin: '0 0 4px',
  lineHeight: '1.4',
};

const ctaSection = {
  textAlign: 'center' as const,
  margin: '24px 0',
};

const ctaButton = {
  display: 'inline-block',
  backgroundColor: '#2563eb',
  color: '#ffffff',
  padding: '12px 24px',
  borderRadius: '6px',
  fontSize: '15px',
  fontWeight: '700',
  textDecoration: 'none',
  textAlign: 'center' as const,
};

const hr = {
  borderColor: '#e2e8f0',
  margin: '28px 0 20px 0',
};

const footer = {
  color: '#94a3b8',
  fontSize: '12px',
  textAlign: 'center' as const,
  lineHeight: '1.5',
  margin: '0',
};

export default AdminBirthdayDigestEmail;
