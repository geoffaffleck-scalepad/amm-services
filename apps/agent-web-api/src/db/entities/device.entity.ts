import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'devices' })
export class Device {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'partner_id', type: 'uuid' })
  partnerId!: string;

  @Column({ name: 'unique_key', type: 'text', nullable: true })
  uniqueKey!: string | null;

  @Column({ type: 'text', nullable: true })
  name!: string | null;

  @Column({ type: 'text', nullable: true })
  status!: string | null;

  @Column({ name: 'installed_at_utc', type: 'timestamptz', nullable: true })
  installedAtUtc!: Date | null;

  @Column({ name: 'last_seen_at_utc', type: 'timestamptz', nullable: true })
  lastSeenAtUtc!: Date | null;

  @Column({ name: 'os_name', type: 'text', nullable: true })
  osName!: string | null;

  @Column({ name: 'os_version', type: 'text', nullable: true })
  osVersion!: string | null;

  @Column({ type: 'text', nullable: true })
  manufacturer!: string | null;

  @Column({ type: 'text', nullable: true })
  model!: string | null;

  @Column({ type: 'bigint', nullable: true })
  ram!: string | null;

  @Column({ name: 'cpu_cores', type: 'int', nullable: true })
  cpuCores!: number | null;

  @Column({ name: 'cpu_model', type: 'text', nullable: true })
  cpuModel!: string | null;

  @Column({ name: 'chrome_version', type: 'text', nullable: true })
  chromeVersion!: string | null;

  @Column({ name: 'edge_version', type: 'text', nullable: true })
  edgeVersion!: string | null;

  @Column({ name: 'firefox_version', type: 'text', nullable: true })
  firefoxVersion!: string | null;

  @Column({ name: 'agent_version', type: 'text', nullable: true })
  agentVersion!: string | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy!: string | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
