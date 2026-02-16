import { type SVGProps } from 'react'
import Image from 'next/image'

export default function Slack(props: SVGProps<SVGSVGElement>) {
    return (
        <Image 
            src="/Slack.svg"
            alt="Slack"
            width={32}
            height={32}
            className="size-8"
        />
    )
}
